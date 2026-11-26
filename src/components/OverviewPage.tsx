import { useEffect } from 'react';
import { useSunDry } from '../context/SunDryContext';
import { formatTemp } from '../services/weatherService';
import { IllustrationVariant, ResilientImage } from './BrandLogo';
import {
  AlertBanner,
  Button,
  CompactEnvCard,
  StatusIndicator,
  SurfaceCard,
} from './ui/SunDryUI';

export function OverviewPage() {
  const {
    mode,
    setMode,
    rainDetected,
    isDaylight,
    firebaseStatus,
    isLiveSensorReading,
    deviceHeartbeatStatus,
    heartbeatAgeSeconds,
    firmwareVersion,
    isHardwareReady,
    lineStatus,
    permissionDenied,
    permissionDeniedPath,
    currentBrowserUid,
    retryFirebaseConnection,
    commandFeedback,
    executeManualCommand,
    rainModalOpen,
    setRainModalOpen,
    handleManualAction,
    canReverseMovement,
    forecastStatus,
    forecastData,
    refreshForecast,
    dryingRecommendation,
    settings,
    setActiveTab,
  } = useSunDry();

  const isLive = firebaseStatus === 'connected';
  const hasForecast =
    Boolean(forecastData) && forecastStatus !== 'no_location' && forecastStatus !== 'error';

  // Close rain confirmation modal on Escape key
  useEffect(() => {
    if (!rainModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRainModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rainModalOpen, setRainModalOpen]);

  // Formatted contextual date
  const formattedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const currentHour = new Date().getHours();
  const greeting =
    currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';

  // Header drying summary line based on real physical states
  let headerOverview = 'Awaiting sensor readings from your patio SunDry unit.';
  if (!isLiveSensorReading) {
    headerOverview =
      firebaseStatus === 'connecting'
        ? 'Connecting to your patio SunDry unit via Firebase Realtime Database. Previous readings are unverified.'
        : 'Firebase connection is offline. Showing last reported readings (unverified). Physical sensor readings are paused.';
  } else if (rainDetected === true) {
    headerOverview = 'Rain is detected on the patio — laundry is safeguarded under the protective shelter.';
  } else if (isDaylight === false) {
    headerOverview = 'Darkness is detected outside — outdoor air drying will resume when daylight returns.';
  } else if (rainDetected === false && isDaylight === true) {
    headerOverview = 'Bright daylight and dry conditions on the patio — ideal for outdoor line drying.';
  }

  // Connection UI badge for Firebase
  const firebaseBadge = {
    connected: { icon: 'cloud_done', label: 'Firebase Online', tone: 'success' as const, spinning: false },
    connecting: { icon: 'sync', label: 'Connecting to Firebase...', tone: 'warning' as const, spinning: true },
    disconnected: { icon: 'cloud_off', label: 'Firebase Offline', tone: 'error' as const, spinning: false },
    permission_denied: { icon: 'lock', label: 'Permission Denied', tone: 'error' as const, spinning: false },
  }[firebaseStatus];

  // Dynamic Device Heartbeat Badge (SunDry V2.4)
  const deviceBadge = {
    online: {
      icon: 'check_circle',
      label:
        heartbeatAgeSeconds !== null
          ? `Device: Online (${heartbeatAgeSeconds}s)`
          : 'Device: Online',
      tone: 'success' as const,
    },
    delayed: {
      icon: 'hourglass_top',
      label:
        heartbeatAgeSeconds !== null
          ? `Device: Delayed (${heartbeatAgeSeconds}s)`
          : 'Device: Delayed',
      tone: 'warning' as const,
    },
    offline: {
      icon: 'cloud_off',
      label:
        heartbeatAgeSeconds !== null
          ? `Device: Offline (${heartbeatAgeSeconds}s ago)`
          : 'Device: Offline',
      tone: 'error' as const,
    },
    unknown: {
      icon: 'help_outline',
      label: 'Device: Unknown',
      tone: 'neutral' as const,
    },
    connection_unavailable: {
      icon: 'wifi_off',
      label: 'Device: Unavailable',
      tone: 'error' as const,
    },
  }[deviceHeartbeatStatus];

  // Dynamic contextual illustration based on actual hardware states
  let heroIllustration: IllustrationVariant = 'protected';
  let heroAlt = 'SunDry clothesline neatly stowed inside its protective patio canopy';

  if (lineStatus === 'Open' || lineStatus === 'Opening') {
    if (rainDetected === true) {
      heroIllustration = 'rain';
      heroAlt = 'SunDry clothesline extended outdoors while rain falls';
    } else if (isDaylight === false) {
      heroIllustration = 'night';
      heroAlt = 'SunDry clothesline extended outdoors at night';
    } else {
      heroIllustration = 'sunny';
      heroAlt = 'SunDry clothesline extended outdoors in warm sunlight';
    }
  } else if (lineStatus === 'Protected' || lineStatus === 'Closing') {
    if (rainDetected === true) {
      heroIllustration = 'rain';
      heroAlt = 'SunDry clothesline retracted safely inside its shelter while rain falls outside';
    } else if (isDaylight === false) {
      heroIllustration = 'night';
      heroAlt = 'SunDry clothesline tucked safely inside its shelter at night under moonlight';
    } else {
      heroIllustration = 'protected';
      heroAlt = 'SunDry clothesline neatly stowed inside its protective patio canopy';
    }
  }

  // Hero status tone and explanation
  let heroStatusTone: 'success' | 'rain' | 'night' | 'warning' | 'neutral' = 'success';
  let heroStatusIcon = 'wb_sunny';
  let heroExplanation =
    mode === 'automatic'
      ? 'Extended outdoors in natural daylight. Automatic protection will retract the line if rain or darkness is detected.'
      : 'Extended outdoors under Manual control. Automatic sensor retraction is currently paused.';

  if (lineStatus === 'Protected') {
    if (rainDetected === true) {
      heroStatusTone = 'rain';
      heroStatusIcon = 'umbrella';
      heroExplanation =
        'Retracted under the weatherproof canopy while rainfall is detected by the patio sensor.';
    } else if (isDaylight === false) {
      heroStatusTone = 'night';
      heroStatusIcon = 'nights_stay';
      heroExplanation =
        'Tucked inside its protective shelter during darkness. Ready to extend when daylight returns.';
    } else {
      heroStatusTone = 'rain';
      heroStatusIcon = 'shield';
      heroExplanation =
        mode === 'manual'
          ? 'Held safely inside the protective shelter under Manual mode.'
          : 'Safely stowed inside its protective shelter.';
    }
  } else if (lineStatus === 'Opening' || lineStatus === 'Closing') {
    heroStatusTone = 'warning';
    heroStatusIcon = 'sync';
    heroExplanation =
      lineStatus === 'Opening'
        ? 'Physical clothesline is currently extending across the patio...'
        : 'Physical clothesline is currently retracting into its protective shelter...';
  } else if (lineStatus === 'Unavailable') {
    heroStatusTone = 'neutral';
    heroStatusIcon = 'help_outline';
    heroExplanation = 'Awaiting servo status from the patio clothesline hardware.';
  }

  // Consumer-facing status title
  const consumerLineTitle =
    lineStatus === 'Open'
      ? 'Clothesline Open'
      : lineStatus === 'Protected'
      ? 'Clothesline Protected'
      : lineStatus === 'Opening'
      ? 'Clothesline Opening'
      : lineStatus === 'Closing'
      ? 'Clothesline Closing'
      : 'Status Unavailable';

  // Smart Drying Assistant — Intelligent evaluation combining physical sensors and Open-Meteo forecasts
  const assistant = dryingRecommendation;
  const recWin = assistant.recommendedWindow;

  // Control Buttons Disabled Rules
  const isOffline = !isLive;
  const isPendingCommand = commandFeedback.status === 'loading';
  const isHardwareOnline = deviceHeartbeatStatus === 'online';

  // Manual buttons are strictly disabled in Automatic mode, while offline, or when device is NOT strictly Online
  const controlsDisabled = mode === 'automatic' || isOffline || !isHardwareOnline || isPendingCommand;
  const modeControlsDisabled = isOffline || !isHardwareOnline;

  // Open button disabled if already open or already opening
  const openDisabled = controlsDisabled || lineStatus === 'Open' || lineStatus === 'Opening';

  // Protect button disabled if already protected or already closing
  const protectDisabled = controlsDisabled || lineStatus === 'Protected' || lineStatus === 'Closing';

  // Manual reversal during movement allowed when previous command has been consumed and hardware is strictly Online
  const canReverseToOpen =
    mode === 'manual' &&
    !isOffline &&
    isHardwareOnline &&
    !isPendingCommand &&
    lineStatus === 'Closing' &&
    canReverseMovement;

  const canReverseToProtect =
    mode === 'manual' &&
    !isOffline &&
    isHardwareOnline &&
    !isPendingCommand &&
    lineStatus === 'Opening' &&
    canReverseMovement;

  const isEffectiveOpenDisabled = canReverseToOpen ? false : openDisabled;
  const isEffectiveProtectDisabled = canReverseToProtect ? false : protectDisabled;

  return (
    <>
      {/* =================================================================== */}
      {/* SECTION A: Dashboard Header                                         */}
      {/* =================================================================== */}
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium text-on-surface-variant">
            <span>{formattedDate}</span>
            <span aria-hidden="true">·</span>
            <span>Patio Clothesline</span>
            <span aria-hidden="true">·</span>
            <span className="text-on-surface-variant/80">{firmwareVersion}</span>
          </div>
          <h1 className="font-headline text-page-title text-on-surface text-balance">
            {greeting}
          </h1>
          <p className="text-[15px] text-on-surface-variant text-pretty max-w-2xl">
            {headerOverview}
          </p>
        </div>

        <div className="hidden lg:flex items-center gap-2.5 self-start md:self-auto shrink-0">
          <StatusIndicator
            icon={firebaseBadge.icon}
            label={firebaseBadge.label}
            tone={firebaseBadge.tone}
            spinning={firebaseBadge.spinning}
          />
          <StatusIndicator
            icon={deviceBadge.icon}
            label={deviceBadge.label}
            tone={deviceBadge.tone}
          />
        </div>
      </header>

      {/* =================================================================== */}
      {/* SECTION B: Real Rain Alert & Connection Warnings                    */}
      {/* =================================================================== */}
      {/* Physical Rain Alert — Depends EXCLUSIVELY on sensor/rainDetected === true */}
      {rainDetected === true && (
        <AlertBanner
          variant={isLiveSensorReading ? 'rain' : 'warning'}
          role="alert"
          icon={isLiveSensorReading ? 'rainy' : 'cloud_off'}
          kicker={isLiveSensorReading ? 'RAIN ALERT' : 'RAIN ALERT (LAST REPORTED)'}
          title={isLiveSensorReading ? "It's raining outside." : 'Rain was detected before connection was lost.'}
          description={
            !isLiveSensorReading
              ? 'Your patio rain sensor previously detected rain, but connection is currently offline. Current live conditions cannot be verified.'
              : mode === 'automatic'
              ? 'Detected by the physical patio rain sensor. Automatic mode keeps your clothesline retracted under shelter.'
              : 'Detected by the physical patio rain sensor. You are in Manual mode — protect your clothes if extended.'
          }
          action={
            isLiveSensorReading && mode === 'manual' && lineStatus === 'Open' ? (
              <Button
                variant="rain"
                size="sm"
                icon="umbrella"
                disabled={isEffectiveProtectDisabled}
                onClick={() => handleManualAction('protect')}
              >
                Protect clothes
              </Button>
            ) : isLiveSensorReading ? (
              <StatusIndicator icon="sensors" label="Physical sensor active" tone="rain" />
            ) : (
              <StatusIndicator icon="help_outline" label="Sensor unverified (Offline)" tone="neutral" />
            )
          }
        />
      )}

      {/* Permission Denied Warning */}
      {permissionDenied && (
        <AlertBanner
          variant="error"
          role="alert"
          icon="lock"
          title="Firebase Permission Denied"
          description={
            currentBrowserUid
              ? `The Firebase Realtime Database rejected read/write requests at /${permissionDeniedPath || 'smart_clothesline'}. Your authenticated browser UID is: ${currentBrowserUid}. Ensure this UID is authorized in database.rules.json.`
              : `The Firebase Realtime Database rejected read/write requests at /${permissionDeniedPath || 'smart_clothesline'}. Authentication is initializing or unapproved. Ensure your browser UID is authorized in database.rules.json.`
          }
          action={
            <Button
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={() => retryFirebaseConnection()}
            >
              Retry Connection
            </Button>
          }
        />
      )}

      {/* Firebase Disconnected Warning */}
      {!isLive && !permissionDenied && (
        <AlertBanner
          variant={firebaseStatus === 'disconnected' ? 'error' : 'warning'}
          role="status"
          icon={firebaseStatus === 'connecting' ? 'sync' : 'cloud_off'}
          spinning={firebaseStatus === 'connecting'}
          title={
            firebaseStatus === 'connecting'
              ? 'Connecting to Firebase...'
              : 'Firebase Disconnected'
          }
          description={
            firebaseStatus === 'connecting'
              ? 'Synchronizing live sensor and servo data from Firebase Realtime Database.'
              : 'Unable to reach Firebase Realtime Database. Sensor updates and remote controls are temporarily paused.'
          }
        />
      )}

      {/* =================================================================== */}
      {/* SECTION C: Top Section (~65% Main Status / ~35% Conditions & Controls) */}
      {/* =================================================================== */}
      <section
        aria-label="Clothesline status and environmental controls"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch"
      >
        {/* Left Column (~65% width): Main Clothesline Status Card — Stretches to match right column */}
        <SurfaceCard
          as="article"
          noPadding
          className="lg:col-span-8 overflow-hidden flex flex-col h-full"
        >
          {/* Dynamic Illustration Stage — Flexible container expands to fill remaining vertical height */}
          <div className="relative flex-1 min-h-[220px] w-full bg-surface-container-low overflow-hidden">
            <ResilientImage
              variant={heroIllustration}
              alt={heroAlt}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute top-3.5 left-3.5 z-10">
              <StatusIndicator
                icon={heroStatusIcon}
                label={consumerLineTitle}
                tone={heroStatusTone}
                spinning={lineStatus === 'Opening' || lineStatus === 'Closing'}
              />
            </div>
          </div>

          {/* Hero Status Details — Positioned directly below illustration with consistent natural padding */}
          <div className="p-5 lg:p-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 shrink-0 bg-surface-container-lowest">
            <div className="flex flex-col gap-1.5 max-w-xl">
              <div className="flex items-center gap-2 text-[12px] sm:text-[13px] font-medium text-on-surface-variant">
                <span>Clothesline status</span>
                <span aria-hidden="true">·</span>
                <span>{mode === 'automatic' ? 'Automatic mode' : 'Manual mode'}</span>
                <span aria-hidden="true">·</span>
                <span className={isLiveSensorReading ? 'text-success font-semibold' : 'text-warning font-semibold'}>
                  {isLiveSensorReading ? 'Verified live' : 'Last reported'}
                </span>
              </div>
              <h2 className="font-headline text-[24px] lg:text-[28px] font-extrabold text-on-surface tracking-tight">
                {consumerLineTitle}
              </h2>
              <p className="text-[13.5px] lg:text-[14px] text-on-surface-variant text-pretty leading-relaxed">
                {heroExplanation}
              </p>
            </div>

            <div className="flex sm:flex-col sm:items-end justify-between gap-1 pt-3 sm:pt-0 border-t sm:border-t-0 border-outline-variant/70 shrink-0">
              <span className="text-[12px] font-medium text-on-surface-variant">Operating mode</span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-primary-container text-on-primary-container">
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {mode === 'automatic' ? 'auto_mode' : 'touch_app'}
                </span>
                <span>{mode === 'automatic' ? 'Automatic' : 'Manual'}</span>
              </span>
            </div>
          </div>
        </SurfaceCard>

        {/* Right Column (~35% width): Compact Environmental Cards + Operating Controls */}
        <div className="lg:col-span-4 flex flex-col gap-3.5 sm:gap-4 h-full">
          {/* 1. Compact Rain Card (~75-85px) — Distinguishes verified live from last-reported */}
          <CompactEnvCard
            label={isLiveSensorReading ? 'Rain' : 'Rain (Last reported)'}
            status={
              rainDetected === null
                ? 'Unavailable'
                : !isLiveSensorReading
                ? rainDetected
                  ? 'Rain detected (unverified)'
                  : 'No rain (unverified)'
                : rainDetected
                ? 'Rain detected'
                : 'No rain'
            }
            icon={
              rainDetected === null
                ? 'help_outline'
                : !isLiveSensorReading
                ? 'cloud_off'
                : rainDetected
                ? 'rainy'
                : 'water_drop'
            }
            indicatorIcon={
              rainDetected === null
                ? 'sync'
                : !isLiveSensorReading
                ? 'help_outline'
                : rainDetected
                ? 'priority_high'
                : 'check'
            }
            tone={
              rainDetected === null || !isLiveSensorReading
                ? 'neutral'
                : rainDetected
                ? 'rain'
                : 'dry'
            }
          />

          {/* 2. Compact Daylight Card (~75-85px) — Distinguishes verified live from last-reported */}
          <CompactEnvCard
            label={isLiveSensorReading ? 'Daylight' : 'Daylight (Last reported)'}
            status={
              isDaylight === null
                ? 'Unavailable'
                : !isLiveSensorReading
                ? isDaylight
                  ? 'Bright (unverified)'
                  : 'Dark (unverified)'
                : isDaylight
                ? 'Bright outside'
                : 'Dark outside'
            }
            icon={
              isDaylight === null
                ? 'help_outline'
                : !isLiveSensorReading
                ? 'cloud_off'
                : isDaylight
                ? 'wb_sunny'
                : 'dark_mode'
            }
            indicatorIcon={
              isDaylight === null
                ? 'sync'
                : !isLiveSensorReading
                ? 'help_outline'
                : isDaylight
                ? 'check'
                : 'nights_stay'
            }
            tone={
              isDaylight === null || !isLiveSensorReading
                ? 'neutral'
                : isDaylight
                ? 'bright'
                : 'dark'
            }
          />

          {/* 3. Operating Mode & Manual Action Buttons Card */}
          <div className="p-4 sm:p-5 rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-card flex flex-col gap-3.5 flex-1 justify-between">
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    tune
                  </span>
                </div>
                <h3 className="font-headline text-[14px] font-bold text-on-surface">Operating Mode</h3>
              </div>
              <span className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">
                {mode === 'automatic' ? 'Auto protection' : 'Manual override'}
              </span>
            </div>

            {/* Elegant Mode Segmented Control */}
            <div
              role="tablist"
              aria-label="Operating mode selector"
              className="grid grid-cols-2 p-1 rounded-xl bg-surface-container border border-outline-variant gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'automatic'}
                disabled={modeControlsDisabled}
                onClick={() => setMode('automatic')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[13px] font-semibold transition-all duration-150 ${
                  modeControlsDisabled
                    ? 'opacity-60 cursor-not-allowed text-on-surface-variant'
                    : 'cursor-pointer'
                } ${
                  mode === 'automatic'
                    ? 'bg-[#245C46] text-white shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  auto_mode
                </span>
                <span>Automatic</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'manual'}
                disabled={modeControlsDisabled}
                onClick={() => setMode('manual')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[13px] font-semibold transition-all duration-150 ${
                  modeControlsDisabled
                    ? 'opacity-60 cursor-not-allowed text-on-surface-variant'
                    : 'cursor-pointer'
                } ${
                  mode === 'manual'
                    ? 'bg-[#245C46] text-white shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  touch_app
                </span>
                <span>Manual</span>
              </button>
            </div>

            {/* Contextual Description beneath selector */}
            <p className="text-[12px] text-on-surface-variant leading-relaxed">
              {!isHardwareOnline
                ? `Operating mode is locked while clothesline is ${deviceHeartbeatStatus.replace('_', ' ')}. ESP32 must be Online.`
                : mode === 'automatic'
                ? 'Automatically protects your clothes from rain and darkness.'
                : 'Take direct control of your clothesline.'}
            </p>

            {/* Compact Manual Action Buttons */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon="wb_sunny"
                disabled={isEffectiveOpenDisabled}
                onClick={() => handleManualAction('open')}
                className="w-full text-[13px]"
              >
                Open Clothesline
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon="shield"
                disabled={isEffectiveProtectDisabled}
                onClick={() => handleManualAction('protect')}
                className="w-full text-[13px]"
              >
                Protect Clothes
              </Button>
            </div>

            {/* Command Feedback or Context Note */}
            {commandFeedback.status !== 'idle' ? (
              <div
                role="status"
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[12px] font-medium ${
                  commandFeedback.status === 'error'
                    ? 'bg-error-container border-error/40 text-on-error-container'
                    : commandFeedback.status === 'success'
                    ? 'bg-success-container border-success/40 text-on-success-container'
                    : 'bg-surface-container-low border-outline-variant text-on-surface'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[16px] shrink-0 ${
                    commandFeedback.status === 'loading' ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                >
                  {commandFeedback.status === 'error'
                    ? 'error'
                    : commandFeedback.status === 'success'
                    ? 'check_circle'
                    : 'sync'}
                </span>
                <span className="truncate">{commandFeedback.message}</span>
              </div>
            ) : (
              <p className="text-[11.5px] text-on-surface-variant">
                {!isHardwareOnline
                  ? `Hardware controls locked: Patio clothesline is ${deviceHeartbeatStatus.replace('_', ' ')}. ESP32 must be Online.`
                  : mode === 'automatic'
                  ? 'Manual buttons are locked while Automatic mode is active.'
                  : isLive
                  ? canReverseMovement
                    ? 'Movement in progress. Reversal is allowed.'
                    : 'Manual mode active. Opening in rain requires confirmation.'
                  : 'Commands disabled while offline.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SECTION D: Smart Drying Assistant (Prominent Full-Width Card)       */}
      {/* =================================================================== */}
      <SurfaceCard as="section" aria-label="Smart Drying Assistant" tone={assistant.cardTone}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Recommendation Lead (7 cols) */}
          <div className="lg:col-span-7 flex items-start gap-4">
            <div
              className={`w-13 h-13 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${assistant.iconBox}`}
            >
              <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                {assistant.icon}
              </span>
            </div>

            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
                <span className="font-semibold text-on-surface-variant">Smart Drying Assistant</span>
                <span aria-hidden="true" className="text-outline">
                  ·
                </span>
                <StatusIndicator
                  icon={assistant.icon}
                  label={assistant.stateTitle}
                  tone={assistant.verdictTone}
                />
              </div>

              <h2 className="font-headline text-[20px] lg:text-[24px] leading-snug font-bold text-on-surface text-balance">
                {assistant.headline}
              </h2>

              <p className="text-[14px] lg:text-[15px] text-on-surface-variant text-pretty">
                {assistant.explanation}
              </p>

              <p className="text-[12px] text-on-surface-variant/85 pt-0.5">
                {assistant.verdictLabel} · Physical sensors always take precedence. Complete drying depends on fabric and airflow.
              </p>
            </div>
          </div>

          {/* Structured Forecast Context Metrics (5 cols) */}
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-outline-variant/75">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12px] font-medium text-on-surface-variant">
                Next suggested drying window
              </span>
              <span className="font-headline text-[16px] font-bold text-on-surface tabular-nums">
                {recWin ? recWin.label : 'No suitable drying window found in the next 24 hours.'}
              </span>
              <span className="text-[12px] text-on-surface-variant">
                {recWin
                  ? recWin.durationNote
                  : hasForecast
                  ? 'Daylight and precipitation probability below 20% are required for a favourable drying window.'
                  : 'Awaiting weather location'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 lg:pt-3 border-t border-outline-variant/60">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-medium text-on-surface-variant">Expected rain</span>
                <span className="font-headline text-[15px] font-bold text-on-surface tabular-nums">
                  {hasForecast && forecastData ? forecastData.nextRainText : 'Unavailable'}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-medium text-on-surface-variant">
                  Rain probability
                </span>
                <span className="font-headline text-[15px] font-bold text-on-surface tabular-nums">
                  {hasForecast && forecastData && forecastData.currentRainChance !== null
                    ? `${forecastData.currentRainChance}% now`
                    : 'Unavailable'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* =================================================================== */}
      {/* SECTION E: Weather Forecast Dashboard (Live Open-Meteo Data)         */}
      {/* =================================================================== */}
      <SurfaceCard as="section" aria-label="Weather forecast" className="flex flex-col gap-6">
        {/* Forecast Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="font-headline text-section-title text-on-surface">Weather Forecast</h2>
              <span className="text-[12px] font-semibold text-on-surface-variant">
                · Live Open-Meteo forecast (advisory only)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-on-surface-variant">
              {settings.weatherLocation ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="inline-flex items-center gap-1 font-medium text-on-surface hover:text-primary transition-colors cursor-pointer"
                  title="Change clothesline location in Settings"
                >
                  <span className="material-symbols-outlined text-[17px] text-primary" aria-hidden="true">
                    location_on
                  </span>
                  <span>{settings.weatherLocation.displayName}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-warning">
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    location_off
                  </span>
                  <span>No location selected</span>
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {forecastData ? forecastData.updatedAtLabel : 'Forecast unavailable'}
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon="refresh"
            spinningIcon={forecastStatus === 'loading'}
            disabled={forecastStatus === 'no_location' || forecastStatus === 'loading'}
            onClick={refreshForecast}
            className="self-start sm:self-auto"
          >
            Refresh
          </Button>
        </div>

        {/* State A: No Location Selected Prompt */}
        {forecastStatus === 'no_location' && (
          <div className="p-6 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  location_searching
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <h3 className="font-headline text-[16px] font-bold text-on-surface">
                  Select your clothesline location
                </h3>
                <p className="text-[13.5px] text-on-surface-variant leading-relaxed">
                  Set your patio location in Settings to display live 24-hour forecasts, precipitation probabilities, and intelligent drying windows.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon="location_on"
              onClick={() => setActiveTab('settings')}
              className="shrink-0"
            >
              Configure Location
            </Button>
          </div>
        )}

        {/* State B: Initial Loading Skeleton */}
        {forecastStatus === 'loading' && !forecastData && (
          <div className="p-8 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col items-center justify-center gap-3 text-center">
            <span className="material-symbols-outlined text-[32px] text-primary animate-spin" aria-hidden="true">
              sync
            </span>
            <p className="text-[14px] font-medium text-on-surface">
              Fetching live weather from Open-Meteo...
            </p>
          </div>
        )}

        {/* State C: Error / Offline with Retry */}
        {(forecastStatus === 'error' || forecastStatus === 'offline') && !forecastData && (
          <div className="p-6 rounded-2xl bg-error-container/40 border border-error/30 text-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-[24px] text-error" aria-hidden="true">
                cloud_off
              </span>
              <p className="text-[14px] font-medium">
                {forecastStatus === 'offline'
                  ? 'No internet connection. Forecast is unavailable offline.'
                  : 'Unable to reach Open-Meteo weather service. Please check network connection.'}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon="refresh"
              onClick={refreshForecast}
            >
              Retry
            </Button>
          </div>
        )}

        {/* State D: Live 24-Hour Forecast Display */}
        {forecastData && (
          <>
            {/* Current Weather Summary Row (12-col grid) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Current Temp & Condition (4 cols) */}
              <div className="lg:col-span-4 p-5 rounded-xl bg-surface-container-low border border-outline-variant flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[36px]" aria-hidden="true">
                    {forecastData.currentIcon}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="font-headline text-[36px] leading-none font-extrabold text-on-surface tabular-nums">
                    {formatTemp(forecastData.currentTempC, settings.tempUnit)}
                  </span>
                  <span className="mt-1 text-[15px] font-medium text-on-surface-variant">
                    {forecastData.currentCondition}
                  </span>
                </div>
              </div>

              {/* 3 Forecast Detail Tiles (8 cols) */}
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-2">
                  <span className="text-[13px] font-medium text-on-surface-variant">
                    Chance of rain
                  </span>
                  <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                    {forecastData.currentRainChance !== null ? `${forecastData.currentRainChance}%` : 'Unavailable'}
                  </span>
                </div>
                <div className="p-5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-2">
                  <span className="text-[13px] font-medium text-on-surface-variant">
                    Min / Max today
                  </span>
                  <span className="font-headline text-[24px] font-bold text-on-surface tabular-nums">
                    {formatTemp(forecastData.minTempC, settings.tempUnit, false)} /{' '}
                    {formatTemp(forecastData.maxTempC, settings.tempUnit)}
                  </span>
                </div>
                <div className="p-5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-2">
                  <span className="text-[13px] font-medium text-on-surface-variant">
                    Expected rain
                  </span>
                  <span className="font-headline text-[18px] font-bold text-on-surface tabular-nums">
                    {forecastData.nextRainText}
                  </span>
                </div>
              </div>
            </div>

            {/* 24-Hour Drying Suitability Timeline */}
            <div className="p-5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14px] font-semibold text-on-surface">
                    24-Hour Drying Suitability Timeline
                  </span>
                  <span className="text-[13px] text-on-surface-variant">
                    {recWin
                      ? `Suggested drying window: ${recWin.label} (${recWin.durationNote})`
                      : 'No suitable drying window found in the next 24 hours.'}
                  </span>
                </div>
                {recWin ? (
                  <StatusIndicator
                    icon="wb_sunny"
                    label={recWin.label}
                    tone="success"
                  />
                ) : (
                  <StatusIndicator
                    icon="event_busy"
                    label="No window (< 20% rain)"
                    tone="neutral"
                  />
                )}
              </div>

              {/* Timeline Bar with Window Highlight */}
              <div className="flex flex-col gap-2">
                <div
                  className="grid gap-1 items-center"
                  style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  aria-label="24-hour drying suitability bar"
                >
                  {forecastData.hourly.map((h, idx) => {
                    let bg = 'bg-primary';
                    if (h.pop === null) {
                      bg = 'bg-outline-variant/60';
                    } else if (h.pop >= 50) {
                      bg = 'bg-rain';
                    } else if (h.isNight) {
                      bg = 'bg-night';
                    } else if (h.pop >= 20) {
                      bg = 'bg-sunlight-yellow';
                    }

                    const inRecWindow =
                      recWin !== null && idx >= recWin.startIdx && idx <= recWin.endIdx;

                    const rainText = h.pop !== null ? `${h.pop}% rain` : 'rain probability unavailable';

                    return (
                      <div key={`${h.timeISO}-${idx}`} className="flex flex-col items-center gap-1">
                        <div
                          className={`w-full rounded-sm transition-all ${bg} ${
                            inRecWindow
                              ? 'h-4 ring-2 ring-primary/45 ring-offset-1 ring-offset-surface-container-low'
                              : 'h-3 opacity-85'
                          }`}
                          title={`${h.label}${h.isTomorrow ? ' (Tomorrow)' : ''}: ${h.cond} (${rainText}, ${formatTemp(h.tempC, settings.tempUnit)})`}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* 6 Real Time Ticks */}
                <div className="flex items-center justify-between text-[12px] font-medium text-on-surface-variant tabular-nums">
                  <span>{forecastData.hourly[0]?.label ?? 'Now'}</span>
                  <span>{forecastData.hourly[4]?.label ?? '+4h'}</span>
                  <span>{forecastData.hourly[8]?.label ?? '+8h'}</span>
                  <span>{forecastData.hourly[12]?.label ?? '+12h'}</span>
                  <span>{forecastData.hourly[16]?.label ?? '+16h'}</span>
                  <span>{forecastData.hourly[20]?.label ?? '+20h'}</span>
                </div>
              </div>

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-outline-variant/70 text-[12px] font-medium text-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-primary inline-block" aria-hidden="true" />
                  Favourable (&lt;20% rain)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-sunlight-yellow inline-block" aria-hidden="true" />
                  Uncertain (20–49% rain)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-rain inline-block" aria-hidden="true" />
                  Likely rain (50%+)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-night inline-block" aria-hidden="true" />
                  Nighttime
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-outline-variant/60 inline-block" aria-hidden="true" />
                  Unavailable
                </span>
              </div>
            </div>

            {/* Horizontally Scrollable 24-Hour Hourly Forecast */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-on-surface">24-Hour Hourly Forecast</span>
                <span className="text-[12px] text-on-surface-variant">Scroll horizontally →</span>
              </div>

              <div
                className="forecast-scroll flex items-stretch gap-3 overflow-x-auto pb-2"
                tabIndex={0}
                aria-label="24-hour hourly forecast"
              >
                {forecastData.hourly.map((h, idx) => {
                  const rainLikely = h.pop !== null && h.pop >= 50;
                  const inRecWindow =
                    recWin !== null && idx >= recWin.startIdx && idx <= recWin.endIdx;

                  const cardCls = rainLikely
                    ? 'bg-rain-container/80 border-rain/40 text-on-rain-container'
                    : h.isNight
                    ? 'bg-night-container/70 border-night/25 text-on-night-container'
                    : inRecWindow
                    ? 'bg-primary-container/65 border-primary/35 text-on-surface'
                    : 'bg-surface-container-low border-outline-variant text-on-surface';

                  const iconColor = rainLikely
                    ? 'text-rain'
                    : h.isNight
                    ? 'text-night'
                    : 'text-secondary';

                  return (
                    <div
                      key={`${h.timeISO}-${idx}`}
                      className={`shrink-0 w-[96px] p-3 rounded-xl border flex flex-col items-center gap-1.5 text-center ${cardCls}`}
                    >
                      <span className="text-[12px] font-semibold tabular-nums leading-tight">{h.label}</span>
                      {h.isTomorrow && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 leading-none">
                          Tmrw
                        </span>
                      )}
                      <span
                        className={`material-symbols-outlined text-[24px] ${iconColor}`}
                        aria-hidden="true"
                      >
                        {h.icon}
                      </span>
                      <span className="font-headline text-[17px] font-bold tabular-nums">
                        {formatTemp(h.tempC, settings.tempUnit, false)}
                      </span>
                      <span className="text-[12px] opacity-85 tabular-nums">
                        {h.pop !== null ? `${h.pop}% rain` : 'Rain N/A'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Open-Meteo Attribution Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-outline-variant/70 text-[12px] text-on-surface-variant">
              <span>
                Weather data provided by{' '}
                <a
                  href="https://open-meteo.com"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary underline hover:text-primary/80"
                >
                  Open-Meteo.com
                </a>{' '}
                (free non-commercial API).
              </span>
              <span>Physical sensors control clothesline movement. Forecasts are advisory only.</span>
            </div>
          </>
        )}
      </SurfaceCard>

      {/* =================================================================== */}
      {/* Confirmation Modal: Manual Open During Active Rain                  */}
      {/* =================================================================== */}
      {rainModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rain-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRainModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
        >
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-elevated flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-rain-container text-rain flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  warning
                </span>
              </div>
              <h3 id="rain-confirm-title" className="font-headline text-[19px] font-bold text-on-surface">
                Open clothesline during rain?
              </h3>
            </div>
            <p className="text-[14px] text-on-surface-variant leading-relaxed text-pretty">
              Your physical patio sensor currently detects active rainfall. Opening the clothesline manually will expose your laundry to rain.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => setRainModalOpen(false)}>
                Keep protected
              </Button>
              <Button
                type="button"
                variant="rain"
                onClick={() => {
                  setRainModalOpen(false);
                  executeManualCommand('open');
                }}
              >
                Open anyway
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
