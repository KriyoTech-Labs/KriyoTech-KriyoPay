/**
 * Camera Integration for Driver PWA
 * Handles photo capture, compression, and base64 encoding for POD uploads
 */

export interface CameraOptions {
  facingMode?: "user" | "environment";
  width?: number;
  height?: number;
  quality?: number;
}

export interface CapturedImage {
  blob: Blob;
  base64: string;
  width: number;
  height: number;
  mimeType: string;
  timestamp: number;
}

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxSizeBytes?: number;
}

const DEFAULT_COMPRESSION: Required<CompressionOptions> = {
  maxWidth: 1920,
  maxHeight: 1080,
  quality: 0.8,
  maxSizeBytes: 2 * 1024 * 1024, // 2MB
};

/**
 * Check if camera is available
 */
export async function isCameraAvailable(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) {
    return false;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((d) => d.kind === "videoinput");
  } catch {
    return false;
  }
}

/**
 * Request camera permission
 */
export async function requestCameraPermission(): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch (error) {
    console.error("Camera permission denied:", error);
    return false;
  }
}

/**
 * Capture photo from camera
 */
export async function capturePhoto(
  options: CameraOptions = {},
): Promise<CapturedImage> {
  const { facingMode = "environment", width = 1920, height = 1080 } = options;

  const constraints: MediaStreamConstraints = {
    video: {
      facingMode,
      width: { ideal: width },
      height: { ideal: height },
    },
  };

  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  const videoTrack = stream.getVideoTracks()[0];

  // Create video element to capture frame
  const video = document.createElement("video");
  video.srcObject = stream;
  video.playsInline = true;
  video.muted = true;

  await video.play();

  // Wait for video to be ready
  await new Promise<void>((resolve) => {
    video.onloadeddata = () => resolve();
  });

  // Create canvas and capture frame
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get canvas context");
  }

  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  // Stop stream
  stream.getTracks().forEach((track) => track.stop());

  // Convert to blob
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to create blob"));
      },
      "image/jpeg",
      0.9,
    );
  });

  // Convert to base64
  const base64 = await blobToBase64(blob);

  return {
    blob,
    base64,
    width: canvas.width,
    height: canvas.height,
    mimeType: "image/jpeg",
    timestamp: Date.now(),
  };
}

/**
 * Pick image from file input (fallback for non-camera devices)
 */
export function pickImageFromFile(accept = "image/*"): Promise<File> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.capture = "environment";

    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        resolve(file);
      } else {
        reject(new Error("No file selected"));
      }
    };

    input.oncancel = () => reject(new Error("File selection cancelled"));
    input.click();
  });
}

/**
 * Convert File to CapturedImage
 */
export async function fileToCapturedImage(file: File): Promise<CapturedImage> {
  const blob = file.slice(0, file.size, file.type);
  const base64 = await blobToBase64(blob);

  // Get dimensions
  const img = new Image();
  const url = URL.createObjectURL(blob);
  img.src = url;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load image"));
  });

  URL.revokeObjectURL(url);

  return {
    blob,
    base64,
    width: img.width,
    height: img.height,
    mimeType: file.type || "image/jpeg",
    timestamp: Date.now(),
  };
}

/**
 * Compress image to meet size requirements
 */
export async function compressImage(
  image: CapturedImage,
  options: CompressionOptions = {},
): Promise<CapturedImage> {
  const opts = { ...DEFAULT_COMPRESSION, ...options };

  // If already small enough, return as-is
  if (
    image.blob.size <= opts.maxSizeBytes &&
    image.width <= opts.maxWidth &&
    image.height <= opts.maxHeight
  ) {
    return image;
  }

  // Create image element
  const img = new Image();
  const url = URL.createObjectURL(image.blob);
  img.src = url;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () =>
      reject(new Error("Failed to load image for compression"));
  });

  // Calculate new dimensions
  let { width, height } = image;
  const aspectRatio = width / height;

  if (width > opts.maxWidth) {
    width = opts.maxWidth;
    height = width / aspectRatio;
  }
  if (height > opts.maxHeight) {
    height = opts.maxHeight;
    width = height * aspectRatio;
  }

  // Draw to canvas with new dimensions
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to get canvas context");
  }

  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(url);

  // Convert to blob with quality
  let quality = opts.quality;
  let compressedBlob: Blob | null = null;

  // Binary search for optimal quality to meet size constraint
  let minQuality = 0.1;
  let maxQuality = opts.quality;

  for (let i = 0; i < 10; i++) {
    quality = (minQuality + maxQuality) / 2;
    compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
    });

    if (!compressedBlob) break;

    if (compressedBlob.size <= opts.maxSizeBytes) {
      minQuality = quality;
    } else {
      maxQuality = quality;
    }

    if (maxQuality - minQuality < 0.02) break;
  }

  if (!compressedBlob || compressedBlob.size > opts.maxSizeBytes * 1.5) {
    // Fallback: use lowest quality
    compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.3);
    });
  }

  const finalBlob = compressedBlob || image.blob;
  const base64 = await blobToBase64(finalBlob);

  return {
    ...image,
    blob: finalBlob,
    base64,
    width,
    height,
    mimeType: "image/jpeg",
    timestamp: Date.now(),
  };
}

/**
 * Convert blob to base64 string
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Remove data URL prefix
      const base64 = result.split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert base64 to blob
 */
export function base64ToBlob(base64: string, mimeType = "image/jpeg"): Blob {
  const byteCharacters = atob(base64);
  const byteArrays = [];

  for (let offset = 0; offset < byteCharacters.length; offset += 512) {
    const slice = byteCharacters.slice(offset, offset + 512);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    byteArrays.push(new Uint8Array(byteNumbers));
  }

  return new Blob(byteArrays, { type: mimeType });
}

/**
 * Create thumbnail from image
 */
export async function createThumbnail(
  image: CapturedImage,
  maxSize = 200,
): Promise<CapturedImage> {
  return compressImage(image, {
    maxWidth: maxSize,
    maxHeight: maxSize,
    quality: 0.7,
    maxSizeBytes: 100 * 1024, // 100KB
  });
}

/**
 * Validate image file
 */
export function validateImageFile(
  file: File,
  maxSizeMB = 5,
): { valid: boolean; error?: string } {
  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
  ];

  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: "Invalid file type. Please upload JPEG, PNG, WebP, or HEIC.",
    };
  }

  const maxSizeBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxSizeBytes) {
    return {
      valid: false,
      error: `File too large. Maximum size is ${maxSizeMB}MB.`,
    };
  }

  return { valid: true };
}

/**
 * Get camera capabilities
 */
export async function getCameraCapabilities(): Promise<
  (MediaTrackCapabilities & { torch?: boolean }) | null
> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    const track = stream.getVideoTracks()[0];
    const capabilities = track.getCapabilities();
    stream.getTracks().forEach((t) => t.stop());
    return capabilities;
  } catch {
    return null;
  }
}

/**
 * Check if device has flash/torch
 */
export async function hasFlash(): Promise<boolean> {
  const capabilities = await getCameraCapabilities();
  return capabilities?.torch === true;
}

export function setTrackTorch(track: MediaStreamTrack, enabled: boolean) {
  const constraint: MediaTrackConstraintSet & { torch: boolean } = {
    torch: enabled,
  };
  return track.applyConstraints({ advanced: [constraint] });
}

/**
 * Toggle flash/torch
 */
export async function toggleFlash(enabled: boolean): Promise<boolean> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    const track = stream.getVideoTracks()[0];
    await setTrackTorch(track, enabled);
    return true;
  } catch {
    return false;
  }
}
