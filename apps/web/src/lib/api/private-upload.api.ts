import { apiClient } from "./api-client";

export type UploadPurpose =
  | "RUNNER_IDENTITY"
  | "AVATAR"
  | "CATALOG_IMAGE"
  | "CHAT_ATTACHMENT"
  | "VENDOR_DOCUMENT"
  | "GAS_EVIDENCE";

interface PresignResponse {
  uploadUrl: string;
  key: string;
  headers?: Record<string, string>;
}

/** Uploads a file via POST /uploads/presign and returns the private storage key chosen by the server. */
export async function uploadPrivateFile(purpose: UploadPurpose, file: File): Promise<string> {
  const presign = await apiClient<PresignResponse>("/uploads/presign", {
    method: "POST",
    body: JSON.stringify({ purpose, contentType: file.type || "application/octet-stream", fileSizeBytes: file.size }),
  });
  const res = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "application/octet-stream", ...(presign.headers ?? {}) },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  return presign.key;
}
