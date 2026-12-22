import { apiClient } from "./api-client";

export type UploadPurpose = "RUNNER_IDENTITY" | "AVATAR" | "CATALOG_IMAGE" | "CHAT_ATTACHMENT" | "VENDOR_DOCUMENT" | "GAS_EVIDENCE";

interface PresignResponse {
  uploadUrl: string;
  key: string;
  headers?: Record<string, string>;
}

export const uploadsApi = {
  /**
   * Uploads straight to storage via a server-issued presigned URL and returns only the private object key.
   * The file never touches browser storage and its preview is never sent anywhere.
   */
  async upload(file: File, purpose: UploadPurpose): Promise<string> {
    const presign = await apiClient<PresignResponse>("/uploads/presign", {
      method: "POST",
      body: JSON.stringify({ purpose, contentType: file.type, fileSizeBytes: file.size }),
    });
    const response = await fetch(presign.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type, ...presign.headers },
      body: file,
    });
    if (!response.ok) throw new Error(`Upload failed (${response.status})`);
    return presign.key;
  },
};
