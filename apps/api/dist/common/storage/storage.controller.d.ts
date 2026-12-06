import { StorageService, PresignedUploadResponse, ImageKitAuthResponse, ImageKitUploadResponse } from "./storage.service";
import { PresignedUploadDto, ImageKitUploadDto } from "./dto/upload.dto";
export declare class StorageController {
    private readonly storageService;
    constructor(storageService: StorageService);
    getImageKitAuth(): ImageKitAuthResponse;
    uploadToImageKit(dto: ImageKitUploadDto): Promise<ImageKitUploadResponse>;
    getPresignedUrl(dto: PresignedUploadDto): Promise<PresignedUploadResponse>;
}
