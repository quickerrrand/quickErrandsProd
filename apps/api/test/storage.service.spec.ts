import { describe, it, expect, vi, beforeEach } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { StorageService, isOwnedUploadKey } from "../src/common/storage/storage.service";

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

  const ACCOUNT = "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7a02";

  it("chooses a public bucket and an uploader-scoped key for avatars", async () => {
    const sign = vi.spyOn(storageService as any, "generateSignedUrl").mockResolvedValue("https://signed.example/put");
    const result = await storageService.presignUpload(ACCOUNT, { purpose: "AVATAR", contentType: "image/png", fileSizeBytes: 1000 });

    expect(result.key).toMatch(new RegExp(`^AVATAR/${ACCOUNT}/[0-9a-f-]{36}\\.png$`));
    expect(result.headers).toEqual({ "Content-Type": "image/png" });
    expect(result.publicUrl).toBe(`https://cdn.quickerrand.app/${result.key}`);
    expect(sign).toHaveBeenCalledWith("quickerrand-public", result.key, "image/png", 900, 1000);
  });

  it("keeps identity, vendor and gas documents private", async () => {
    const sign = vi.spyOn(storageService as any, "generateSignedUrl").mockResolvedValue("https://signed.example/put");
    for (const purpose of ["RUNNER_IDENTITY", "VENDOR_DOCUMENT", "GAS_EVIDENCE", "CHAT_ATTACHMENT"] as const) {
      const result = await storageService.presignUpload(ACCOUNT, { purpose, contentType: "image/jpeg", fileSizeBytes: 2048 });
      expect(result.publicUrl).toBeUndefined();
      expect(sign).toHaveBeenLastCalledWith("quickerrand-private", result.key, "image/jpeg", 900, 2048);
    }
  });

  it("rejects disallowed types and oversize files per purpose", async () => {
    await expect(
      storageService.presignUpload(ACCOUNT, { purpose: "AVATAR", contentType: "application/pdf", fileSizeBytes: 10 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      storageService.presignUpload(ACCOUNT, { purpose: "CATALOG_IMAGE", contentType: "image/svg+xml", fileSizeBytes: 10 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      storageService.presignUpload(ACCOUNT, { purpose: "AVATAR", contentType: "image/png", fileSizeBytes: 3 * 1024 * 1024 }),
    ).rejects.toThrow(BadRequestException);
  });

  it("signs Content-Type and Content-Length into a real presigned URL", async () => {
    const result = await storageService.presignUpload(ACCOUNT, { purpose: "AVATAR", contentType: "image/png", fileSizeBytes: 1234 });
    const signed = new URL(result.uploadUrl).searchParams.get("X-Amz-SignedHeaders") ?? "";
    expect(signed.split(";")).toEqual(expect.arrayContaining(["content-length", "content-type", "host"]));
  });

  it("recognises only upload keys owned by the given account and purpose", () => {
    const key = `CHAT_ATTACHMENT/${ACCOUNT}/0b5c2f1e-1d2c-4f7a-9a52-7c1f0e2d3b4a.jpg`;
    expect(isOwnedUploadKey(key, "CHAT_ATTACHMENT", ACCOUNT)).toBe(true);
    expect(isOwnedUploadKey(key, "CHAT_ATTACHMENT", "someone-else")).toBe(false);
    expect(isOwnedUploadKey(key.replace("CHAT_ATTACHMENT", "RUNNER_IDENTITY"), "CHAT_ATTACHMENT", ACCOUNT)).toBe(false);
    expect(isOwnedUploadKey("https://evil.example/x.jpg", "CHAT_ATTACHMENT", ACCOUNT)).toBe(false);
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
});
