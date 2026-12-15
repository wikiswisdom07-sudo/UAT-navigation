import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Camera, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';

export interface PhotoPickerFieldProps {
  label?: string;
  helperText?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  existingPreviewUrl?: string | null;
  disabled?: boolean;
  showCameraOption?: boolean;
  compact?: boolean;
  errorMessage?: string | null;
  idPrefix?: string;
  galleryInputId?: string;
  cameraInputId?: string;
}

function formatReadableBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function validateQuickPhotoSelection(file: File): string | null {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (
    mime.includes('heic') ||
    mime.includes('heif') ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  ) {
    return 'This photo is in HEIC format. Please use Take Photo or convert the image to JPG or PNG.';
  }

  const allowedMime =
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    (mime === '' &&
      (name.endsWith('.jpg') ||
        name.endsWith('.jpeg') ||
        name.endsWith('.png') ||
        name.endsWith('.webp')));

  if (!allowedMime) {
    return 'Please select a JPEG, PNG, or WebP photograph.';
  }

  if (file.size <= 0 || file.size > 15 * 1024 * 1024) {
    return 'Photograph must be smaller than 15 MB (compressed to 5 MB max on upload).';
  }

  return null;
}

/**
 * Accessible mobile-first image selector providing separate synchronized triggers
 * for native camera capture ("Take Photo") and device gallery/file explorer ("Choose From Gallery"),
 * instant preview, retake/replace, and removal without losing same-file selection.
 */
export function PhotoPickerField({
  label = 'Add a Photograph (optional)',
  helperText = 'Photos are resized and stripped of private camera metadata before upload (max 5 MB).',
  file,
  onFileChange,
  existingPreviewUrl = null,
  disabled = false,
  showCameraOption = true,
  compact = false,
  errorMessage = null,
  idPrefix,
  galleryInputId,
  cameraInputId,
}: PhotoPickerFieldProps) {
  const generatedId = useId();
  const galleryId =
    galleryInputId ?? (idPrefix ? `${idPrefix}-gallery` : `${generatedId}-gallery`);
  const cameraId =
    cameraInputId ?? (idPrefix ? `${idPrefix}-camera` : `${generatedId}-camera`);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [localError, setLocalError] = useState<string | null>(null);
  const [objectPreviewUrl, setObjectPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setObjectPreviewUrl(null);
      return;
    }

    if (typeof URL.createObjectURL !== 'function') {
      setObjectPreviewUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setObjectPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    // Reset value immediately so selecting the same filename again still triggers onChange
    event.target.value = '';

    if (!picked) {
      return;
    }

    const validationError = validateQuickPhotoSelection(picked);
    if (validationError) {
      setLocalError(validationError);
      onFileChange(null);
      return;
    }

    setLocalError(null);
    onFileChange(picked);
  };

  const activePreview = objectPreviewUrl ?? existingPreviewUrl;
  const activeError = errorMessage ?? localError;

  return (
    <div className="space-y-2.5">
      <div>
        <p className="text-xs font-semibold text-[#17231E]">{label}</p>
        {helperText ? (
          <p className="mt-0.5 text-[11px] text-[#61736B] leading-relaxed">{helperText}</p>
        ) : null}
      </div>

      {/* Hidden native inputs triggered directly inside click handlers */}
      <input
        ref={cameraInputRef}
        id={cameraId}
        type="file"
        accept="image/*"
        capture="environment"
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Take Photo using device camera"
      />
      <input
        ref={galleryInputRef}
        id={galleryId}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif"
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose From Gallery"
      />

      {activePreview ? (
        <div className="overflow-hidden rounded-[var(--radius-control)] border border-[#DCE5DF] bg-[#F3F7F4]">
          <img
            src={activePreview}
            alt={file ? `Selected photograph preview: ${file.name}` : 'Current image preview'}
            className={`w-full object-cover ${compact ? 'max-h-40' : 'max-h-52'}`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE5DF] bg-white px-3 py-2">
            <div className="min-w-0 text-xs">
              <p className="font-medium text-[#17231E] truncate">
                {file ? file.name : 'Current published / saved image'}
              </p>
              {file ? (
                <p className="text-[11px] text-[#61736B]">{formatReadableBytes(file.size)}</p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {showCameraOption ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5 text-[#39865F]" aria-hidden="true" />
                  <span>Retake</span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={disabled}
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#205A3E] hover:bg-[#F3F7F4] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Replace</span>
              </button>

              {file ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setLocalError(null);
                    onFileChange(null);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#ED2637] hover:bg-[#FDECEE] cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {showCameraOption ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => cameraInputRef.current?.click()}
              className="flex-1 min-w-[140px] inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[#205A3E] bg-[#E6EFE9] px-3.5 py-2 text-xs font-semibold text-[#205A3E] hover:bg-[#DCEAE1] cursor-pointer disabled:opacity-50"
            >
              <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Take Photo</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={disabled}
            onClick={() => galleryInputRef.current?.click()}
            className="flex-1 min-w-[140px] inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3.5 py-2 text-xs font-semibold text-[#17231E] hover:bg-[#F3F7F4] cursor-pointer disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4 shrink-0 text-[#39865F]" aria-hidden="true" />
            <span>Choose From Gallery</span>
          </button>
        </div>
      )}

      {activeError ? (
        <p role="alert" className="text-xs font-medium text-[#ED2637]">
          {activeError}
        </p>
      ) : null}
    </div>
  );
}
