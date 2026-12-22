import { Injectable, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
// ImageKit uses CommonJS `export =`, so this import form preserves its constructor
// at runtime when the Nest API is compiled as CommonJS.
import ImageKit = require("imagekit");

export interface PresignedUploadRequest {
  bucketType: "public" | "private";
  folder: "vendors" | "catalog" | "runners" | "chat" | "avatars";
  filename: string;
  contentType: string;
  fileSizeBytes?: number;
}

export interface PresignedUploadResponse {
  uploadUrl: string;
  fileKey: string;
  publicUrl?: string;
  expiresInSeconds: number;
}

export interface ImageKitAuthResponse {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
}

export interface ImageKitUploadResponse {
  fileId: string;
  name: string;
  url: string;
  thumbnailUrl: string;
  filePath: string;
  fileType: string;
  size: number;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_DOC_SIZE = 10 * 1024 * 1024; // 10MB

@Injectable()
export class StorageService {
  private readonly s3Client: S3Client;
  private readonly publicBucket: string;
  private readonly privateBucket: string;
  private readonly publicDomain: string;

  private readonly imageKit: ImageKit;
  private readonly imageKitPublicKey: string;
  private readonly imageKitUrlEndpoint: string;

  constructor(private readonly config: ConfigService) {
    const accountId = this.config.get<string>("R2_ACCOUNT_ID", "local-r2-account");
    const accessKeyId = this.config.get<string>("R2_ACCESS_KEY_ID", "local-access-key");
    const secretAccessKey = this.config.get<string>("R2_SECRET_ACCESS_KEY", "local-secret-key");

    this.publicBucket = this.config.get<string>("R2_BUCKET_PUBLIC", "quickerrand-public");
    this.privateBucket = this.config.get<string>("R2_BUCKET_PRIVATE", "quickerrand-private");
    this.publicDomain = this.config.get<string>("R2_PUBLIC_DOMAIN", "https://cdn.quickerrand.app").replace(/\/$/, "");

    this.s3Client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    // ImageKit Initialization
    this.imageKitPublicKey = this.config.get<string>("IMAGEKIT_PUBLIC_KEY", "public_quickerrand_demo");
    const imageKitPrivateKey = this.config.get<string>("IMAGEKIT_PRIVATE_KEY", "private_quickerrand_demo");
    this.imageKitUrlEndpoint = this.config.get<string>("IMAGEKIT_URL_ENDPOINT", "https://ik.imagekit.io/quickerrand").replace(/\/$/, "");

    this.imageKit = new ImageKit({
      publicKey: this.imageKitPublicKey,
      privateKey: imageKitPrivateKey,
      urlEndpoint: this.imageKitUrlEndpoint,
    });
  }

  /**
   * Generates ImageKit client-side upload authentication parameters.
   */
  getImageKitAuth(token?: string, expire?: number): ImageKitAuthResponse {
    const auth = this.imageKit.getAuthenticationParameters(token, expire);
    return {
      token: auth.token,
      expire: auth.expire,
      signature: auth.signature,
      publicKey: this.imageKitPublicKey,
      urlEndpoint: this.imageKitUrlEndpoint,
    };
  }

  /**
   * Direct server-side upload to ImageKit.
   */
  async uploadToImageKit(request: {
    file: string | Buffer;
    fileName: string;
    folder?: string;
    tags?: string[];
    useUniqueFileName?: boolean;
  }): Promise<ImageKitUploadResponse> {
    const res = await this.imageKit.upload({
      file: request.file,
      fileName: request.fileName,
      folder: request.folder || "/quickerrand",
      tags: request.tags,
      useUniqueFileName: request.useUniqueFileName !== false,
    });

    return {
      fileId: res.fileId,
      name: res.name,
      url: res.url,
      thumbnailUrl: res.thumbnailUrl,
      filePath: res.filePath,
      fileType: res.fileType,
      size: res.size,
    };
  }

  async getPresignedUploadUrl(request: PresignedUploadRequest): Promise<PresignedUploadResponse> {
    if (!ALLOWED_MIME_TYPES.has(request.contentType.toLowerCase())) {
      throw new BadRequestException(
        `Disallowed file type: ${request.contentType}. Allowed types: ${Array.from(ALLOWED_MIME_TYPES).join(", ")}`,
      );
    }

    const maxSize = request.contentType === "application/pdf" ? MAX_DOC_SIZE : MAX_IMAGE_SIZE;
    if (request.fileSizeBytes && request.fileSizeBytes > maxSize) {
      throw new BadRequestException(`File size exceeds maximum permitted limit (${maxSize / (1024 * 1024)}MB)`);
    }

    const sanitizedFilename = request.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileKey = `${request.folder}/${randomUUID()}-${sanitizedFilename}`;
    const bucket = request.bucketType === "public" ? this.publicBucket : this.privateBucket;
    const expiresIn = 900; // 15 minutes

    const uploadUrl = await this.generateSignedUrl(bucket, fileKey, request.contentType, expiresIn);

    return {
      uploadUrl,
      fileKey,
      publicUrl: request.bucketType === "public" ? `${this.publicDomain}/${fileKey}` : undefined,
      expiresInSeconds: expiresIn,
    };
  }

  protected async generateSignedUrl(
    bucket: string,
    key: string,
    contentType: string,
    expiresIn: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async getPresignedDownloadUrl(fileKey: string, expiresIn = 300): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.privateBucket,
      Key: fileKey,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }
}
