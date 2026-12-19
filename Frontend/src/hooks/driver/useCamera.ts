/**
 * Hook for camera capture and image processing
 */

import { useState, useCallback, useRef, useEffect } from "react";
import {
  capturePhoto,
  pickImageFromFile,
  compressImage,
  createThumbnail,
  fileToCapturedImage,
  validateImageFile,
  isCameraAvailable,
  requestCameraPermission,
  type CapturedImage,
  type CameraOptions,
  type CompressionOptions,
} from "@/lib/driver/camera";

export interface UseCameraOptions {
  compression?: CompressionOptions;
  onCapture?: (image: CapturedImage) => void;
  onError?: (error: Error) => void;
}

export function useCamera(options: UseCameraOptions = {}) {
  const [isActive, setIsActive] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [capturedImage, setCapturedImage] = useState<CapturedImage | null>(
    null,
  );
  const [thumbnail, setThumbnail] = useState<CapturedImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const { compression, onCapture, onError } = options;

  // Check camera availability on mount
  useEffect(() => {
    const checkCamera = async () => {
      const available = await isCameraAvailable();
      if (!available) {
        setError("Camera not available on this device");
      }
    };
    checkCamera();
  }, []);

  const requestPermission = useCallback(async () => {
    setError(null);
    try {
      const granted = await requestCameraPermission();
      setPermissionGranted(granted);
      return granted;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Permission denied";
      setError(message);
      onError?.(err instanceof Error ? err : new Error(message));
      return false;
    }
  }, [onError]);

  const startCamera = useCallback(
    async (options: { facingMode?: "user" | "environment" } = {}) => {
      if (!videoRef.current) return;

      setError(null);
      setLoading(true);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: options.facingMode || "environment",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setIsActive(true);
        setPermissionGranted(true);
        setError(null);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to start camera";
        setError(message);
        onError?.(err instanceof Error ? err : new Error(message));
      } finally {
        setLoading(false);
      }
    },
    [onError],
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsActive(false);
  }, []);

  const capture = useCallback(async () => {
    if (!videoRef.current || !isActive) return;

    setLoading(true);
    setError(null);

    try {
      const canvas = document.createElement("canvas");
      const video = videoRef.current!;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Failed to get canvas context");

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Failed to create blob"))),
          "image/jpeg",
          0.9,
        );
      });

      const base64 = await blobToBase64(blob);
      const image: CapturedImage = {
        blob,
        base64,
        width: canvas.width,
        height: canvas.height,
        mimeType: "image/jpeg",
        timestamp: Date.now(),
      };

      // Compress if needed
      let finalImage = image;
      if (compression) {
        finalImage = await compressImage(image, compression);
      }

      // Create thumbnail
      const thumb = await createThumbnail(finalImage);

      setCapturedImage(finalImage);
      setThumbnail(thumb);
      onCapture?.(finalImage);

      return finalImage;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Capture failed";
      setError(message);
      onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    } finally {
      setLoading(false);
    }
  }, [compression, isActive, onCapture, onError]);

  const captureFromFile = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const file = await pickImageFromFile("image/*");
      const validation = validateImageFile(file);
      if (!validation.valid) {
        throw new Error(validation.error);
      }

      let image = await fileToCapturedImage(file);

      // Compress if needed
      if (compression) {
        image = await compressImage(image, compression);
      }

      // Create thumbnail
      const thumb = await createThumbnail(image);

      setCapturedImage(image);
      setThumbnail(thumb);
      onCapture?.(image);

      return image;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "File selection failed";
      setError(message);
      onError?.(err instanceof Error ? err : new Error(message));
      throw err;
    } finally {
      setLoading(false);
    }
  }, [compression, onCapture, onError]);

  const clearCapture = useCallback(() => {
    setCapturedImage(null);
    setThumbnail(null);
    setError(null);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return {
    // State
    isActive,
    permissionGranted,
    capturedImage,
    thumbnail,
    loading,
    error,
    videoRef,
    // Actions
    requestPermission,
    startCamera,
    stopCamera,
    capture,
    captureFromFile,
    clearCapture,
  };
}

// Helper function
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.split(",")[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Hook for POD (Proof of Delivery) specific camera capture
 */
export function usePODCamera() {
  const camera = useCamera({
    compression: {
      maxWidth: 1920,
      maxHeight: 1080,
      quality: 0.85,
      maxSizeBytes: 2 * 1024 * 1024, // 2MB for POD
    },
  });

  const [podImages, setPodImages] = useState<CapturedImage[]>([]);

  const addPODImage = useCallback((image: CapturedImage) => {
    setPodImages((prev) => [...prev, image]);
  }, []);

  const removePODImage = useCallback((index: number) => {
    setPodImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearPODImages = useCallback(() => {
    setPodImages([]);
  }, []);

  return {
    ...camera,
    podImages,
    addPODImage,
    removePODImage,
    clearPODImages,
    hasImages: podImages.length > 0,
  };
}

/**
 * Hook for fuel/toll receipt capture
 */
export function useReceiptCamera() {
  return useCamera({
    compression: {
      maxWidth: 1600,
      maxHeight: 1200,
      quality: 0.8,
      maxSizeBytes: 1.5 * 1024 * 1024, // 1.5MB for receipts
    },
  });
}

/**
 * Hook for incident photo capture (multiple photos)
 */
export function useIncidentCamera() {
  const camera = useCamera({
    compression: {
      maxWidth: 1600,
      maxHeight: 1200,
      quality: 0.8,
      maxSizeBytes: 2 * 1024 * 1024,
    },
  });

  const [incidentImages, setIncidentImages] = useState<CapturedImage[]>([]);

  const addIncidentImage = useCallback((image: CapturedImage) => {
    setIncidentImages((prev) => [...prev, image]);
  }, []);

  const removeIncidentImage = useCallback((index: number) => {
    setIncidentImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearIncidentImages = useCallback(() => {
    setIncidentImages([]);
  }, []);

  return {
    ...camera,
    incidentImages,
    addIncidentImage,
    removeIncidentImage,
    clearIncidentImages,
    imageCount: incidentImages.length,
  };
}
