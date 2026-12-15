import { useEffect, useState } from 'react';
import { useSiteMediaOptional } from '../../context/SiteMediaContext';

interface BrandLogoProps {
  variant?: 'dark' | 'light';
}

export function BrandLogo({ variant = 'dark' }: BrandLogoProps) {
  const isLight = variant === 'light';
  const { universityCrest } = useSiteMediaOptional();
  const [crestLoadFailed, setCrestLoadFailed] = useState(false);

  useEffect(() => {
    setCrestLoadFailed(false);
  }, [universityCrest.src]);

  const showAuthorizedCrest =
    universityCrest.authorized &&
    Boolean(universityCrest.src) &&
    !crestLoadFailed;

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      {showAuthorizedCrest && universityCrest.src ? (
        <img
          src={universityCrest.src}
          alt={universityCrest.alt}
          onError={() => setCrestLoadFailed(true)}
          className="h-8 w-auto object-contain shrink-0"
        />
      ) : (
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
            isLight
              ? 'bg-white/15 text-white border border-white/20'
              : 'bg-[#205A3E] text-white'
          }`}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4.5 w-4.5"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <circle
              cx="12"
              cy="12"
              r="8.5"
              stroke="currentColor"
              strokeOpacity="0.4"
              strokeWidth="1.5"
            />
            <polygon points="12,5 15,12 12,10.8 9,12" fill="#ED2637" />
            <polygon points="12,19 15,12 12,13.2 9,12" fill="#FFFFFF" />
          </svg>
        </span>
      )}

      <span
        className={`font-[family-name:var(--font-display)] text-lg font-bold tracking-tight ${
          isLight ? 'text-white' : 'text-[#17231E]'
        }`}
      >
        UAT Navigate
      </span>
    </span>
  );
}
