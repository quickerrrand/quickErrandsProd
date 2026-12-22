import { describe, it, expect, vi, beforeEach } from "vitest";
import { imageKitApi } from "./imagekit.api";
import * as apiClientModule from "./api-client";

describe("imageKitApi", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches authentication parameters from the backend", async () => {
    const mockAuth = {
      token: "test-token-123",
      expire: 1729000000,
      signature: "test-signature-abc",
      publicKey: "public_test_key",
      urlEndpoint: "https://ik.imagekit.io/quickerrand",
    };

    vi.spyOn(apiClientModule, "apiClient").mockResolvedValue(mockAuth);

    const auth = await imageKitApi.getAuthParameters();

    expect(auth.token).toBe("test-token-123");
    expect(auth.signature).toBe("test-signature-abc");
    expect(auth.urlEndpoint).toContain("ik.imagekit.io");
  });

  it("uploads a file to ImageKit using retrieved auth parameters", async () => {
    const mockAuth = {
      token: "test-token-123",
      expire: 1729000000,
      signature: "test-signature-abc",
      publicKey: "public_test_key",
      urlEndpoint: "https://ik.imagekit.io/quickerrand",
    };

    vi.spyOn(imageKitApi, "getAuthParameters").mockResolvedValue(mockAuth);

    const mockUploadResponse = {
      url: "https://ik.imagekit.io/quickerrand/vendors/banner.jpg",
      fileId: "ik_file_999",
      thumbnailUrl: "https://ik.imagekit.io/quickerrand/tr:n-media_library_thumbnail/vendors/banner.jpg",
      name: "banner.jpg",
      size: 54321,
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockUploadResponse,
    } as unknown as Response);

    const blob = new Blob(["test image content"], { type: "image/jpeg" });
    const result = await imageKitApi.upload(blob, {
      fileName: "banner.jpg",
      folder: "/quickerrand/vendors",
      tags: ["store", "banner"],
    });

    expect(result.url).toBe("https://ik.imagekit.io/quickerrand/vendors/banner.jpg");
    expect(result.fileId).toBe("ik_file_999");
    expect(global.fetch).toHaveBeenCalledWith(
      "https://upload.imagekit.io/api/v1/files/upload",
      expect.objectContaining({
        method: "POST",
      }),
    );
  });

  it("builds transformed ImageKit URLs with responsive query parameters", () => {
    const baseUrl = "https://ik.imagekit.io/quickerrand/vendors/logo.png";
    const transformed = imageKitApi.buildTransformedUrl(baseUrl, {
      width: 300,
      height: 300,
      quality: 80,
      format: "webp",
    });

    expect(transformed).toContain("tr=w-300,h-300,q-80,f-webp");
  });

  it("returns original URL unmodified if not an ImageKit URL", () => {
    const localUrl = "/images/food-placeholder.png";
    const transformed = imageKitApi.buildTransformedUrl(localUrl, { width: 200 });

    expect(transformed).toBe(localUrl);
  });
});
