import { useState } from 'react';

export const SUNDRY_ILLUSTRATIONS = {
  sunny: '/src/assets/images/sundry_sunny_open_1795638509092.jpg',
  rain: '/src/assets/images/sundry_rain_protected_1795638511425.jpg',
  night: '/src/assets/images/sundry_night_protected_1795638514385.jpg',
  protected: '/src/assets/images/sundry_dry_protected_1795638513279.jpg',
  clearMeadow: '/src/assets/images/sundry_clear_meadow_1795638536920.jpg',
} as const;

export type IllustrationVariant = keyof typeof SUNDRY_ILLUSTRATIONS;

export function BrandLogo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/sundry-symbol.png"
      alt="SunDry eco symbol"
      width={size}
      height={size}
      className={`shrink-0 object-contain rounded-xl select-none ${className}`}
      loading="eager"
    />
  );
}

export function BrandHeaderLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center shrink-0 ${className}`}>
      {/* Light theme logo */}
      <img
        src="/sundry-logo.png"
        alt="SunDry – Smart Automatic Clothesline"
        className="h-9 sm:h-10 lg:h-11 w-auto max-w-[200px] sm:max-w-[220px] object-contain dark:hidden select-none"
        loading="eager"
      />
      {/* Dark theme logo */}
      <img
        src="/sundry-logo-dark.png"
        alt="SunDry – Smart Automatic Clothesline"
        className="h-9 sm:h-10 lg:h-11 w-auto max-w-[200px] sm:max-w-[220px] object-contain hidden dark:block select-none"
        loading="eager"
      />
    </div>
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
