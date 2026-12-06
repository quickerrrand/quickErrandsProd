export declare class PresignedUploadDto {
    bucketType: "public" | "private";
    folder: "vendors" | "catalog" | "runners" | "chat" | "avatars";
    filename: string;
    contentType: string;
    fileSizeBytes?: number;
}
export declare class ImageKitUploadDto {
    file: string;
    fileName: string;
    folder?: string;
    tags?: string[];
}
