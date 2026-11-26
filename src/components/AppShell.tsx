import React from 'react';
import { useSunDry } from '../context/SunDryContext';
import { NavTab } from '../types/sundry';
import { BrandLogo } from './BrandLogo';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: string }> = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    firebaseStatus,
    deviceHeartbeatStatus,
    heartbeatAgeSeconds,
    firmwareVersion,
    lastSyncedLabel,
  } = useSunDry();

  const firebaseSummary = {
    connected: {
      icon: 'cloud_done',
      label: 'Firebase Connected',
      tone: 'text-success',
      badgeTone: 'bg-success-container text-on-success-container border-success/30',
    },
    connecting: {
      icon: 'sync',
      label: 'Connecting...',
      tone: 'text-warning',
      badgeTone: 'bg-warning-container text-on-warning-container border-warning/30',
    },
    disconnected: {
      icon: 'cloud_off',
      label: 'Firebase Offline',
      tone: 'text-error',
      badgeTone: 'bg-error-container text-on-error-container border-error/30',
    },
    permission_denied: {
      icon: 'lock',
      label: 'Access Denied',
      tone: 'text-error',
      badgeTone: 'bg-error-container text-on-error-container border-error/30',
    },
  }[firebaseStatus];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-background text-on-background">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[272px] lg:shrink-0 bg-surface-container-lowest border-r border-outline-variant p-6 justify-between sticky top-0 h-screen">
        <div className="flex flex-col gap-8">
          {/* Refined Brand Mark */}
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-3.5 text-left rounded-xl p-1 -m-1 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
          >
            <BrandLogo size={40} />
            <div className="flex flex-col">
              <span className="font-headline text-[20px] leading-tight font-extrabold tracking-tight text-primary">
                SunDry
              </span>
              <span className="text-[12px] font-medium text-on-surface-variant">
                Smart Automatic Clothesline
              </span>
            </div>
          </button>

          {/* Primary Navigation (3 destinations) */}
          <nav aria-label="Main navigation" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-3.5 px-4 py-3 min-h-[46px] rounded-xl text-[15px] font-semibold transition-all duration-150 ease-out text-left cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container shadow-xs'
                      : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[21px]"
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Real IoT Connectivity & Firmware Status */}
        <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-on-surface truncate">
              Patio Clothesline
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[12px] font-semibold shrink-0 ${firebaseSummary.tone}`}
            >
              <span
                className={`material-symbols-outlined text-[15px] ${
                  firebaseStatus === 'connecting' ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                {firebaseSummary.icon}
              </span>
              <span>{firebaseSummary.label}</span>
            </span>
          </div>

          <div className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
            <div className="flex items-center justify-between gap-2">
              <span>Device status:</span>
              <span
                className={`font-semibold tabular-nums ${
                  deviceHeartbeatStatus === 'online'
                    ? 'text-success'
                    : deviceHeartbeatStatus === 'delayed'
                    ? 'text-warning'
                    : deviceHeartbeatStatus === 'offline'
                    ? 'text-error'
                    : 'text-on-surface-variant'
                }`}
              >
                {deviceHeartbeatStatus === 'online'
                  ? `Online (${heartbeatAgeSeconds ?? 0}s)`
                  : deviceHeartbeatStatus === 'delayed'
                  ? `Delayed (${heartbeatAgeSeconds ?? 0}s)`
                  : deviceHeartbeatStatus === 'offline'
                  ? `Offline (${heartbeatAgeSeconds ?? 0}s)`
                  : deviceHeartbeatStatus === 'unknown'
                  ? 'Unknown'
                  : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Firmware:</span>
              <span className="font-semibold text-on-surface">{firmwareVersion}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-outline-variant/70 flex items-center justify-between gap-2 text-[11px] text-on-surface-variant tabular-nums">
            <span className="truncate">{lastSyncedLabel}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8 pb-24 lg:pb-12">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-6 lg:gap-8">
          {/* Mobile Top Brand Bar */}
          <div className="flex lg:hidden items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-2.5 cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <BrandLogo size={32} />
              <div className="flex flex-col text-left">
                <span className="font-headline text-[18px] leading-tight font-extrabold text-primary">
                  SunDry
                </span>
                <span className="text-[11px] font-medium text-on-surface-variant">
                  Smart Automatic Clothesline
                </span>
              </div>
            </button>

            <span
              className={`inline-flex items-center gap-1 text-[12px] font-semibold ${firebaseSummary.tone}`}
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  firebaseStatus === 'connecting' ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              >
                {firebaseSummary.icon}
              </span>
              <span>{firebaseSummary.label}</span>
            </span>
          </div>

          {children}
        </div>
      </main>

      {/* Mobile Persistent Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant px-4 py-2"
      >
        <div className="grid grid-cols-2 gap-2 max-w-xs mx-auto">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[48px] rounded-xl cursor-pointer transition-colors duration-150 ${
                  isActive
                    ? 'text-on-primary-container bg-primary-container'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span
                  className="material-symbols-outlined text-[22px]"
                  style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="text-[12px] font-semibold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
