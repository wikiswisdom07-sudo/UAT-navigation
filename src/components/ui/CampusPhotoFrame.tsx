import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { useSiteMediaOptional } from '../../context/SiteMediaContext';
import type { CampusPhotoKey } from '../../types/navigation';

interface CampusPhotoFrameProps {
  photoKey: CampusPhotoKey;
  aspectClassName?: string;
  showCaptionOverlay?: boolean;
  className?: string;
}

export function CampusPhotoFrame({
  photoKey,
  aspectClassName = 'aspect-[16/10]',
  showCaptionOverlay = false,
  className = '',
}: CampusPhotoFrameProps) {
  const { getCampusPhoto } = useSiteMediaOptional();
  const asset = getCampusPhoto(photoKey);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [photoKey, asset.src]);

  const hasValidPhoto = Boolean(asset.src) && !imageError;

  return (
    <figure
      className={`relative overflow-hidden rounded-[var(--radius-card)] bg-[#F3F7F4] ${aspectClassName} ${className}`}
    >
      {hasValidPhoto && asset.src ? (
        <>
          <img
            src={asset.src}
            alt={asset.alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="h-full w-full object-cover"
          />
          {showCaptionOverlay ? (
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#17231E]/85 via-[#17231E]/45 to-transparent px-4 pt-8 pb-3 text-white">
              <p className="text-sm font-semibold leading-snug">{asset.title}</p>
              <p className="text-xs text-white/85">{asset.caption}</p>
            </figcaption>
          ) : null}
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#F3F7F4] px-5 py-6 text-center border border-[#DCE5DF] rounded-[var(--radius-card)]">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#39865F] shadow-[var(--shadow-card)]">
            <Camera className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#17231E]">{asset.title}</p>
          <p className="mt-1 text-xs text-[#43554D]">{asset.caption}</p>
          <p className="mt-2 text-[11px] text-[#61736B]">
            Campus photograph pending upload
          </p>
        </div>
      )}
    </figure>
  );
}
