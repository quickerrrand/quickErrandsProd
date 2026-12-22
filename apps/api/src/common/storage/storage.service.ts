import { Injectable, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";
// ImageKit uses CommonJS `export =`, so this import form preserves its constructor
// at runtime when the Nest API is compiled as CommonJS.
import ImageKit = require("imagekit");

export const UPLOAD_PURPOSES = [
  "RUNNER_IDENTITY",
  "AVATAR",
  "CATALOG_IMAGE",
  "CHAT_ATTACHMENT",
  "VENDOR_DOCUMENT",
  "GAS_EVIDENCE",
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const DOC_TYPES: Record<string, string> = { ...IMAGE_TYPES, "application/pdf": "pdf" };
const MB = 1024 * 1024;

/** Server-side policy per purpose: bucket visibility, allowed types and size cap. */
const PURPOSE_POLICY: Record<UploadPurpose, { visibility: "public" | "private"; types: Record<string, string>; maxBytes: number }> = {
  RUNNER_IDENTITY: { visibility: "private", types: DOC_TYPES, maxBytes: 10 * MB },
  VENDOR_DOCUMENT: { visibility: "private", types: DOC_TYPES, maxBytes: 10 * MB },
  GAS_EVIDENCE: { visibility: "private", types: DOC_TYPES, maxBytes: 10 * MB },
  CHAT_ATTACHMENT: { visibility: "private", types: IMAGE_TYPES, maxBytes: 5 * MB },
  AVATAR: { visibility: "public", types: IMAGE_TYPES, maxBytes: 2 * MB },
  CATALOG_IMAGE: { visibility: "public", types: IMAGE_TYPES, maxBytes: 5 * MB },
};

export interface PresignRequest {
  purpose: UploadPurpose;
  contentType: string;
  fileSizeBytes: number;
}

export interface PresignResponse {
  uploadUrl: string;
  key: string;
  /** Headers the client must send with the PUT; they are part of the signature. */
  headers: Record<string, string>;
  publicUrl?: string;
  expiresInSeconds: number;
}

/** True when `key` was produced by presign for this purpose and uploader. */
export function isOwnedUploadKey(key: string, purpose: UploadPurpose, accountId: string): boolean {
  return new RegExp(`^${purpose}/${accountId}/[0-9a-f-]{36}\\.[a-z]{3,4}$`).test(key);
}

export interface ImageKitAuthResponse {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
}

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
    // Local-only placeholders; validateConfig requires real values in production.
    const accountId = this.config.get<string>("R2_ACCOUNT_ID") || "local-r2-account";
    const accessKeyId = this.config.get<string>("R2_ACCESS_KEY_ID") || "local-access-key";
    const secretAccessKey = this.config.get<string>("R2_SECRET_ACCESS_KEY") || "local-secret-key";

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
    this.imageKitPublicKey = this.config.get<string>("IMAGEKIT_PUBLIC_KEY") || "public_quickerrand_demo";
    const imageKitPrivateKey = this.config.get<string>("IMAGEKIT_PRIVATE_KEY") || "private_quickerrand_demo";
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

  async presignUpload(accountId: string, request: PresignRequest): Promise<PresignResponse> {
    const policy = PURPOSE_POLICY[request.purpose];
    if (!policy) throw new BadRequestException("Unknown upload purpose");
    const contentType = request.contentType.toLowerCase().trim();
    const ext = policy.types[contentType];
    if (!ext) {
      throw new BadRequestException(`File type not allowed for ${request.purpose}: ${Object.keys(policy.types).join(", ")}`);
    }
    if (!Number.isInteger(request.fileSizeBytes) || request.fileSizeBytes <= 0 || request.fileSizeBytes > policy.maxBytes) {
      throw new BadRequestException(`File must be between 1 byte and ${policy.maxBytes / MB}MB`);
    }

    const key = `${request.purpose}/${accountId}/${randomUUID()}.${ext}`;
    const bucket = policy.visibility === "public" ? this.publicBucket : this.privateBucket;
    const expiresIn = 900;
    const uploadUrl = await this.generateSignedUrl(bucket, key, contentType, expiresIn, request.fileSizeBytes);

    return {
      uploadUrl,
      key,
      headers: { "Content-Type": contentType },
      publicUrl: policy.visibility === "public" ? `${this.publicDomain}/${key}` : undefined,
      expiresInSeconds: expiresIn,
    };
  }

  protected async generateSignedUrl(
    bucket: string,
    key: string,
    contentType: string,
    expiresIn: number,
    contentLength: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    });

    // Content-Type and Content-Length are signed, so the PUT must match the declared file exactly.
    return getSignedUrl(this.s3Client, command, {
      expiresIn,
      signableHeaders: new Set(["content-type", "content-length"]),
    });
  }

  /** Short-lived GET URL for a private object (identity, vendor and gas documents, chat attachments). */
  async getPresignedDownloadUrl(fileKey: string, expiresIn = 300): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.privateBucket,
      Key: fileKey,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /** Permanently deletes a private object (retention purges). Deleting a missing key succeeds. */
  async deletePrivateObject(fileKey: string): Promise<void> {
    await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.privateBucket, Key: fileKey }));
  }
}
