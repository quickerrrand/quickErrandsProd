import { ConfigService } from "@nestjs/config";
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
export declare class StorageService {
    private readonly config;
    private readonly s3Client;
    private readonly publicBucket;
    private readonly privateBucket;
    private readonly publicDomain;
    private readonly imageKit;
    private readonly imageKitPublicKey;
    private readonly imageKitUrlEndpoint;
    constructor(config: ConfigService);
    getImageKitAuth(token?: string, expire?: number): ImageKitAuthResponse;
    uploadToImageKit(request: {
        file: string | Buffer;
        fileName: string;
        folder?: string;
        tags?: string[];
        useUniqueFileName?: boolean;
    }): Promise<ImageKitUploadResponse>;
    getPresignedUploadUrl(request: PresignedUploadRequest): Promise<PresignedUploadResponse>;
    protected generateSignedUrl(bucket: string, key: string, contentType: string, expiresIn: number): Promise<string>;
    getPresignedDownloadUrl(fileKey: string, expiresIn?: number): Promise<string>;
}
