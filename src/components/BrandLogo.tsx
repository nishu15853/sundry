import { useState } from 'react';

export const SUNDRY_ILLUSTRATIONS = {
  sunny: '/src/assets/images/sundry_sunny_open_1795638509092.jpg',
  rain: '/src/assets/images/sundry_rain_protected_1795638511425.jpg',
  night: '/src/assets/images/sundry_night_protected_1795638514385.jpg',
  protected: '/src/assets/images/sundry_dry_protected_1795638513279.jpg',
  clearMeadow: '/src/assets/images/sundry_clear_meadow_1795638536920.jpg',
} as const;

export type IllustrationVariant = keyof typeof SUNDRY_ILLUSTRATIONS;

export function BrandLogo({ size = 40 }: { size?: 32 | 40 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="44" height="44" rx="13" fill="#245C46" />
      <circle cx="30" cy="14" r="5.2" fill="#F4C95D" />
      <path
        d="M30 5.5V7.2M30 20.8V22.5M38.5 14H36.8M23.2 14H21.5M36 8L34.8 9.2M25.2 18.8L24 20M36 20L34.8 18.8M25.2 9.2L24 8"
        stroke="#F4C95D"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M9 28C15.5 30.8 28.5 30.8 35 28"
        stroke="#F7F8F3"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M10.5 22.5V34M33.5 22.5V34"
        stroke="#F7F8F3"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <rect x="15" y="29.3" width="5.8" height="7" rx="1.4" fill="#E5F1EB" />
      <rect x="22.8" y="29.3" width="5.8" height="5.6" rx="1.4" fill="#F4C95D" fillOpacity="0.88" />
    </svg>
  );
}

interface ResilientImageProps {
  variant: IllustrationVariant;
  alt: string;
  className?: string;
}

export function ResilientImage({ variant, alt, className = '' }: ResilientImageProps) {
  const src = SUNDRY_ILLUSTRATIONS[variant];
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = failedSrc === src;

  if (hasError) {
    const bgMap: Record<IllustrationVariant, string> = {
      sunny: 'from-primary-container via-surface-container-low to-secondary-container/70',
      rain: 'from-rain-container via-surface-container-low to-surface-container',
      night: 'from-night-container via-surface-container-low to-surface-container',
      protected: 'from-surface-container via-surface-container-low to-primary-container/40',
      clearMeadow: 'from-secondary-container/60 via-surface-container-low to-primary-container/60',
    };

    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${bgMap[variant]} p-6 text-center ${className}`}
      >
        <span className="material-symbols-outlined text-[40px] text-primary" aria-hidden="true">
          {variant === 'rain'
            ? 'rainy'
            : variant === 'night'
            ? 'nights_stay'
            : variant === 'protected'
            ? 'shield'
            : 'wb_sunny'}
        </span>
        <span className="mt-2 text-xs font-medium text-on-surface-variant">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}
