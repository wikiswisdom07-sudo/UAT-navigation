import {
  ALLOWED_INPUT_IMAGE_MIME_TYPES,
  MAX_INPUT_IMAGE_BYTES,
  MAX_PROCESSED_IMAGE_DIMENSION_PX,
  MAX_STORAGE_IMAGE_BYTES,
} from '../../config/storage';

export interface ProcessedImageResult {
  blob: Blob;
  mimeType: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
  width: number;
  height: number;
  originalBytes: number;
  processedBytes: number;
}

function isHeicOrHeif(file: File): boolean {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime.includes('heic') ||
    mime.includes('heif') ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

async function verifyImageMagicBytes(file: File): Promise<boolean> {
  const slice = file.slice(0, 12);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length < 12) {
    return false;
  }

  // JPEG: FF D8 FF
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;

  // WEBP: RIFF....WEBP
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  return isJpeg || isPng || isWebp;
}

function loadBitmap(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Validates file type via MIME and magic-byte header, resizes for mobile delivery,
 * and re-encodes through Canvas to strip EXIF metadata (GPS/camera/device info).
 */
export async function validateAndStripExifImage(
  file: File,
): Promise<ProcessedImageResult> {
  if (isHeicOrHeif(file)) {
    throw new Error(
      'This iPhone/HEIC photo format cannot be uploaded directly here. Please take a photo with the camera button or export/convert the photo to JPG or PNG first.',
    );
  }

  const lowerName = file.name.toLowerCase();
  const hasAllowedExtension =
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.webp');

  if (
    !ALLOWED_INPUT_IMAGE_MIME_TYPES.has(file.type.toLowerCase()) &&
    !(file.type === '' && hasAllowedExtension)
  ) {
    throw new Error('Only JPEG, PNG, and WebP photographs are supported.');
  }

  if (file.size <= 0 || file.size > MAX_INPUT_IMAGE_BYTES) {
    throw new Error(
      'Selected photograph must be smaller than 15 MB before compression (5 MB max upload).',
    );
  }

  const validHeader = await verifyImageMagicBytes(file);
  if (!validHeader) {
    throw new Error('This file does not appear to be a valid JPEG, PNG, or WebP photograph.');
  }

  const img = await loadBitmap(file);
  const scale = Math.min(
    1,
    MAX_PROCESSED_IMAGE_DIMENSION_PX / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processing is unavailable in this browser.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let extension: 'webp' | 'jpg' = 'webp';
  let blob = await canvasToBlob(canvas, 'image/webp', 0.84);

  if (!blob || blob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    extension = 'jpg';
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  }

  if (!blob) {
    throw new Error('Failed to process and compress photograph.');
  }

  if (blob.size > MAX_STORAGE_IMAGE_BYTES) {
    throw new Error('Compressed photograph exceeds the 5 MB upload limit.');
  }

  return {
    blob,
    mimeType,
    extension,
    width: targetWidth,
    height: targetHeight,
    originalBytes: file.size,
    processedBytes: blob.size,
  };
}

export function buildUniquePhotoPath(locationId: string, extension: 'webp' | 'jpg'): string {
  const safeLocationId = locationId.replace(/[^a-zA-Z0-9_-]/g, '') || 'location';
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `locations/${safeLocationId}/${uniqueId}.${extension}`;
}

export function buildUniqueSiteMediaPath(slotKey: string, extension: 'webp' | 'jpg'): string {
  const safeSlot = slotKey.replace(/[^a-zA-Z0-9_-]/g, '-') || 'site-slot';
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `site-media/${safeSlot}/${uniqueId}.${extension}`;
}

