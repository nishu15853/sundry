import React from 'react';
import { IllustrationVariant, ResilientImage } from '../BrandLogo';

/* ============================================================================
 * 1. SurfaceCard — Unified card container (20–24px padding, 16px radius, soft depth)
 * ========================================================================== */
interface SurfaceCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'article' | 'div';
  tone?: 'default' | 'subtle' | 'primary' | 'rain' | 'night' | 'warning';
  noPadding?: boolean;
}

export function SurfaceCard({
  as: Tag = 'div',
  tone = 'default',
  noPadding = false,
  className = '',
  children,
  ...rest
}: SurfaceCardProps) {
  const toneStyles: Record<NonNullable<SurfaceCardProps['tone']>, string> = {
    default: 'bg-surface-container-lowest border-outline-variant',
    subtle: 'bg-surface-container-low border-outline-variant',
    primary: 'bg-primary-container/65 border-primary/25',
    rain: 'bg-rain-container/80 border-rain/30',
    night: 'bg-night-container/80 border-night/30',
    warning: 'bg-warning-container/75 border-warning/30',
  };

  return (
    <Tag
      className={`rounded-2xl border shadow-card ${toneStyles[tone]} ${
        noPadding ? '' : 'p-5 lg:p-6'
      } ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* ============================================================================
 * 2. SummaryCard — Prominent KPI / summary metric card
 * ========================================================================== */
interface SummaryCardProps {
  label: string;
  value: string;
  subtext?: string;
  icon: string;
  accent?: 'primary' | 'rain' | 'secondary' | 'neutral';
}

export function SummaryCard({
  label,
  value,
  subtext,
  icon,
  accent = 'rain',
}: SummaryCardProps) {
  const iconTone: Record<NonNullable<SummaryCardProps['accent']>, string> = {
    primary: 'bg-primary-container text-on-primary-container',
    rain: 'bg-rain-container text-rain',
    secondary: 'bg-secondary-container text-on-secondary-container',
    neutral: 'bg-surface-container text-on-surface-variant',
  };

  return (
    <SurfaceCard as="article" className="h-full flex flex-col justify-between gap-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-on-surface-variant">{label}</span>
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconTone[accent]}`}
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            {icon}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-headline text-metric-lg text-on-surface tabular-nums">{value}</span>
        {subtext && <span className="text-xs text-on-surface-variant">{subtext}</span>}
      </div>
    </SurfaceCard>
  );
}

/* ============================================================================
 * 3. CompactEnvCard — Modern compact horizontal sensor status card (~75–85px)
 * ========================================================================== */
export interface CompactEnvCardProps {
  label: string;
  status: string;
  icon: string;
  indicatorIcon?: string;
  tone?: 'dry' | 'rain' | 'bright' | 'dark' | 'neutral';
}

export function CompactEnvCard({
  label,
  status,
  icon,
  indicatorIcon = 'check',
  tone = 'neutral',
}: CompactEnvCardProps) {
  const toneMap = {
    dry: {
      card: 'bg-surface-container-lowest border-outline-variant hover:border-emerald-500/40',
      iconBox: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      indicator: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    },
    rain: {
      card: 'bg-blue-50/70 dark:bg-blue-950/25 border-blue-400/40',
      iconBox: 'bg-blue-500/15 text-blue-700 dark:bg-blue-500/25 dark:text-blue-300',
      indicator: 'bg-blue-500/20 text-blue-700 dark:text-blue-300',
    },
    bright: {
      card: 'bg-surface-container-lowest border-outline-variant hover:border-amber-500/40',
      iconBox: 'bg-amber-500/15 text-amber-700 dark:bg-amber-500/25 dark:text-amber-300',
      indicator: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    },
    dark: {
      card: 'bg-indigo-50/60 dark:bg-indigo-950/25 border-indigo-400/30',
      iconBox: 'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-300',
      indicator: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    },
    neutral: {
      card: 'bg-surface-container-low border-outline-variant',
      iconBox: 'bg-surface-container text-on-surface-variant',
      indicator: 'bg-surface-container text-on-surface-variant',
    },
  }[tone];

  return (
    <div
      className={`p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 min-h-[76px] shadow-xs transition-colors ${toneMap.card}`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${toneMap.iconBox}`}
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            {icon}
          </span>
        </div>
        <div className="flex flex-col min-w-0">
          <span className="text-[12px] font-medium text-on-surface-variant leading-none">
            {label}
          </span>
          <span className="font-headline text-[16px] sm:text-[17px] font-bold text-on-surface truncate mt-1 leading-tight">
            {status}
          </span>
        </div>
      </div>

      <div
        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${toneMap.indicator}`}
      >
        <span className="material-symbols-outlined text-[15px] font-semibold" aria-hidden="true">
          {indicatorIcon}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3b. EnvStatusCard — Environmental sensor reading card (Rain / Daylight)
 * ========================================================================== */
interface EnvStatusCardProps {
  label: string;
  value: string;
  detail: string;
  freshness: string;
  icon: string;
  tone: 'primary' | 'secondary' | 'rain' | 'night' | 'neutral';
}

export function EnvStatusCard({
  label,
  value,
  detail,
  freshness,
  icon,
  tone,
}: EnvStatusCardProps) {
  const cardSurface: Record<EnvStatusCardProps['tone'], string> = {
    primary: 'bg-surface-container-lowest border-outline-variant',
    secondary: 'bg-surface-container-lowest border-outline-variant',
    rain: 'bg-rain-container/55 border-rain/35',
    night: 'bg-night-container/55 border-night/35',
    neutral: 'bg-surface-container-low border-outline-variant',
  };

  const iconBox: Record<EnvStatusCardProps['tone'], string> = {
    primary: 'bg-primary-container text-on-primary-container',
    secondary: 'bg-secondary-container text-on-secondary-container',
    rain: 'bg-rain text-on-rain',
    night: 'bg-night text-on-night',
    neutral: 'bg-surface-container text-on-surface-variant',
  };

  return (
    <article
      className={`flex-1 rounded-2xl border p-5 lg:p-6 shadow-card flex flex-col justify-between gap-4 transition-colors duration-150 ${cardSurface[tone]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-on-surface-variant">{label}</span>
          <span className="font-headline text-[22px] lg:text-[24px] leading-tight font-bold text-on-surface">
            {value}
          </span>
        </div>
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${iconBox[tone]}`}
        >
          <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
            {icon}
          </span>
        </div>
      </div>

      <div className="pt-3 border-t border-outline-variant/70 flex items-center justify-between gap-2 text-[13px] text-on-surface-variant">
        <span className="truncate">{detail}</span>
        <span className="shrink-0 font-medium tabular-nums">{freshness}</span>
      </div>
    </article>
  );
}

/* ============================================================================
 * 4. Button — Standardized accessible action button
 * ========================================================================== */
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'rain' | 'ghost';
  size?: 'md' | 'sm';
  icon?: string;
  spinningIcon?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  spinningIcon = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const variantCls: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-primary text-on-primary hover:opacity-92 disabled:bg-surface-container-high disabled:text-on-surface-variant',
    secondary:
      'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low disabled:bg-surface-container-high disabled:text-on-surface-variant',
    rain: 'bg-rain text-on-rain hover:opacity-92 disabled:opacity-50',
    ghost:
      'bg-transparent text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
  };

  const sizeCls =
    size === 'sm' ? 'px-3.5 py-2 min-h-[40px] text-[13px]' : 'px-5 py-2.5 min-h-[44px] text-[14px]';

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${variantCls[variant]} ${sizeCls} ${className}`}
      {...rest}
    >
      {icon && (
        <span
          className={`material-symbols-outlined text-[19px] ${spinningIcon ? 'animate-spin' : ''}`}
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <span>{children}</span>
    </button>
  );
}

/* ============================================================================
 * 5. SegmentedControl — Accessible tablist control
 * ========================================================================== */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  fullWidth?: boolean;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  value,
  options,
  onChange,
  fullWidth = false,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container border border-outline-variant ${
        fullWidth ? 'w-full' : ''
      }`}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-[9px] text-[14px] font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
              fullWidth ? 'flex-1' : ''
            } ${
              selected
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {opt.icon && (
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 6. ToggleSwitch — Clean accessible boolean switch
 * ========================================================================== */
interface ToggleSwitchProps {
  checked: boolean;
  describedBy?: string;
  label?: string;
  onToggle: () => void;
}

export function ToggleSwitch({ checked, describedBy, label, onToggle }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
        checked ? 'bg-primary' : 'bg-outline-variant'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-150 ease-out ${
          checked ? 'translate-x-5 bg-on-primary' : 'translate-x-0 bg-surface-container-lowest'
        }`}
      />
    </button>
  );
}

/* ============================================================================
 * 7. StatusIndicator — Explicit icon + text state indicator (never hue-only)
 * ========================================================================== */
interface StatusIndicatorProps {
  icon: string;
  label: string;
  tone: 'success' | 'warning' | 'error' | 'rain' | 'night' | 'neutral';
  spinning?: boolean;
}

export function StatusIndicator({
  icon,
  label,
  tone,
  spinning = false,
}: StatusIndicatorProps) {
  const toneCls: Record<StatusIndicatorProps['tone'], string> = {
    success: 'bg-success-container text-on-success-container border-success/25',
    warning: 'bg-warning-container text-on-warning-container border-warning/30',
    error: 'bg-error-container text-on-error-container border-error/30',
    rain: 'bg-rain-container text-on-rain-container border-rain/30',
    night: 'bg-night-container text-on-night-container border-night/30',
    neutral: 'bg-surface-container text-on-surface-variant border-outline-variant',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[13px] font-semibold whitespace-nowrap shrink-0 ${toneCls[tone]}`}
    >
      <span
        className={`material-symbols-outlined text-[17px] ${spinning ? 'animate-spin' : ''}`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span>{label}</span>
    </span>
  );
}

/* ============================================================================
 * 8. AlertBanner — Prominent contextual alert
 * ========================================================================== */
interface AlertBannerProps {
  variant: 'rain' | 'warning' | 'error' | 'success' | 'info';
  icon: string;
  kicker?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  role?: 'alert' | 'status';
  spinning?: boolean;
}

export function AlertBanner({
  variant,
  icon,
  kicker,
  title,
  description,
  action,
  role = 'status',
  spinning = false,
}: AlertBannerProps) {
  const styles: Record<AlertBannerProps['variant'], { wrap: string; iconBox: string; kicker: string }> = {
    rain: {
      wrap: 'bg-rain-container border-rain text-on-rain-container',
      iconBox: 'bg-rain text-on-rain',
      kicker: 'text-rain',
    },
    warning: {
      wrap: 'bg-warning-container border-warning/45 text-on-warning-container',
      iconBox: 'bg-warning text-on-warning',
      kicker: 'text-warning',
    },
    error: {
      wrap: 'bg-error-container border-error/45 text-on-error-container',
      iconBox: 'bg-error text-on-error',
      kicker: 'text-error',
    },
    success: {
      wrap: 'bg-success-container border-success/40 text-on-success-container',
      iconBox: 'bg-success text-on-success',
      kicker: 'text-success',
    },
    info: {
      wrap: 'bg-surface-container-low border-outline-variant text-on-surface',
      iconBox: 'bg-surface-container text-on-surface-variant',
      kicker: 'text-on-surface-variant',
    },
  };

  const s = styles[variant];

  return (
    <div
      role={role}
      className={`rounded-2xl border p-4 lg:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${s.wrap}`}
    >
      <div className="flex items-start sm:items-center gap-3.5">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${s.iconBox}`}
        >
          <span
            className={`material-symbols-outlined text-[22px] ${spinning ? 'animate-spin' : ''}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          {kicker && (
            <span className={`text-[12px] font-bold tracking-wider uppercase ${s.kicker}`}>
              {kicker}
            </span>
          )}
          <span className="font-headline text-[16px] lg:text-[18px] font-bold leading-snug">
            {title}
          </span>
          {description && <span className="text-[14px] opacity-90">{description}</span>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ============================================================================
 * 9. EmptyState — Serene empty/fallback view with custom illustration
 * ========================================================================== */
interface EmptyStateProps {
  illustration?: IllustrationVariant;
  icon?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({
  illustration,
  icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <SurfaceCard className="py-10 lg:py-12 text-center flex flex-col items-center justify-center gap-4">
      {illustration ? (
        <ResilientImage
          variant={illustration}
          alt={title}
          className="w-60 h-44 object-cover rounded-xl border border-outline-variant/60"
        />
      ) : (
        icon && (
          <div className="w-14 h-14 rounded-2xl bg-surface-container text-on-surface-variant flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
              {icon}
            </span>
          </div>
        )
      )}
      <div className="flex flex-col gap-1.5 max-w-md">
        <h3 className="font-headline text-section-title text-on-surface">{title}</h3>
        <p className="text-[14px] lg:text-[15px] text-on-surface-variant text-pretty">
          {description}
        </p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </SurfaceCard>
  );
}
