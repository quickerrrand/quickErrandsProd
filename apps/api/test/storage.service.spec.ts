import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { StorageService } from "../src/common/storage/storage.service";

describe("StorageService", () => {
  let storageService: StorageService;
  let configService: ConfigService;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string, defaultValue?: any) => {
        const config: Record<string, any> = {
          R2_ACCOUNT_ID: "test-account-id",
          R2_ACCESS_KEY_ID: "test-access-key",
          R2_SECRET_ACCESS_KEY: "test-secret-key",
          R2_BUCKET_PUBLIC: "quickerrand-public",
          R2_BUCKET_PRIVATE: "quickerrand-private",
          R2_PUBLIC_DOMAIN: "https://cdn.quickerrand.app",
        };
        return config[key] ?? defaultValue;
      }),
    } as unknown as ConfigService;

    storageService = new StorageService(configService);
  });

  it("should generate a presigned PUT URL for a valid public image", async () => {
    // Mock getSignedUrl internally
    vi.spyOn(storageService as any, "generateSignedUrl").mockResolvedValue(
      "https://test-account-id.r2.cloudflarestorage.com/quickerrand-public/vendors/logo.png?X-Amz-Signature=xyz",
    );

    const result = await storageService.getPresignedUploadUrl({
      bucketType: "public",
      folder: "vendors",
      filename: "logo.png",
      contentType: "image/png",
    });

    expect(result).toHaveProperty("uploadUrl");
    expect(result.uploadUrl).toContain("quickerrand-public");
    expect(result).toHaveProperty("fileKey");
    expect(result.fileKey).toMatch(/^vendors\/[a-f0-9-]+-logo\.png$/);
    expect(result.publicUrl).toContain("https://cdn.quickerrand.app/vendors/");
  });

  it("should reject disallowed MIME types with BadRequestException", async () => {
    await expect(
      storageService.getPresignedUploadUrl({
        bucketType: "public",
        folder: "vendors",
        filename: "script.exe",
        contentType: "application/x-msdownload",
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("should not return a public URL for private documents", async () => {
    vi.spyOn(storageService as any, "generateSignedUrl").mockResolvedValue(
      "https://test-account-id.r2.cloudflarestorage.com/quickerrand-private/runners/doc.pdf?signature",
    );

    const result = await storageService.getPresignedUploadUrl({
      bucketType: "private",
      folder: "runners",
      filename: "id_card.pdf",
      contentType: "application/pdf",
    });

    expect(result.publicUrl).toBeUndefined();
    expect(result.fileKey).toMatch(/^runners\/[a-f0-9-]+-id_card\.pdf$/);
  });

  it("should generate valid ImageKit client upload authentication parameters", () => {
    const auth = storageService.getImageKitAuth();
    expect(auth).toHaveProperty("token");
    expect(auth).toHaveProperty("expire");
    expect(auth).toHaveProperty("signature");
    expect(auth).toHaveProperty("publicKey");
    expect(auth).toHaveProperty("urlEndpoint");
    expect(typeof auth.token).toBe("string");
    expect(typeof auth.expire).toBe("number");
    expect(typeof auth.signature).toBe("string");
  });

  it("should upload file directly to ImageKit when requested", async () => {
    const mockUploadResponse = {
      fileId: "file_ik_123",
      name: "banner.jpg",
      url: "https://ik.imagekit.io/quickerrand/vendors/banner.jpg",
      thumbnailUrl: "https://ik.imagekit.io/quickerrand/tr:n-media_library_thumbnail/vendors/banner.jpg",
      filePath: "/vendors/banner.jpg",
      fileType: "image",
      size: 102400,
    };

    vi.spyOn((storageService as any).imageKit, "upload").mockResolvedValue(mockUploadResponse as any);

    const res = await storageService.uploadToImageKit({
      file: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      fileName: "banner.png",
      folder: "/quickerrand/vendors",
    });

    expect(res.fileId).toBe("file_ik_123");
    expect(res.url).toContain("https://ik.imagekit.io");
    expect(res.filePath).toBe("/vendors/banner.jpg");
  });
});
