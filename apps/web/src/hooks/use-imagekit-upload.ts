'use client';

import { useState, useCallback } from 'react';
import { imageKitApi, ImageKitUploadResult } from '../lib/api/imagekit.api';

export interface UseImageKitUploadReturn {
  isUploading: boolean;
  uploadError: string | null;
  uploadedResult: ImageKitUploadResult | null;
  uploadFile: (
    file: File | Blob,
    options?: { fileName?: string; folder?: string; tags?: string[] },
  ) => Promise<ImageKitUploadResult>;
  reset: () => void;
}

export function useImageKitUpload(): UseImageKitUploadReturn {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedResult, setUploadedResult] = useState<ImageKitUploadResult | null>(null);

  const uploadFile = useCallback(
    async (
      file: File | Blob,
      options?: { fileName?: string; folder?: string; tags?: string[] },
    ): Promise<ImageKitUploadResult> => {
      setIsUploading(true);
      setUploadError(null);
      try {
        const result = await imageKitApi.upload(file, options);
        setUploadedResult(result);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to upload image';
        setUploadError(message);
        throw err;
      } finally {
        setIsUploading(false);
      }
    },
    [],
  );

  const reset = useCallback(() => {
    setIsUploading(false);
    setUploadError(null);
    setUploadedResult(null);
  }, []);

  return {
    isUploading,
    uploadError,
    uploadedResult,
    uploadFile,
    reset,
  };
}
