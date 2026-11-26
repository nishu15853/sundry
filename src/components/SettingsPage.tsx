import { useEffect, useRef, useState } from 'react';
import { useSunDry } from '../context/SunDryContext';
import { notificationService, NotificationState } from '../services/notificationService';
import { searchCities } from '../services/weatherService';
import { ThemePreference, WeatherLocation } from '../types/sundry';
import {
  Button,
  SegmentedControl,
  StatusIndicator,
  SurfaceCard,
  ToggleSwitch,
} from './ui/SunDryUI';

// Popular quick-select cities for convenient one-click selection
const QUICK_CITIES: WeatherLocation[] = [
  {
    name: 'Bengaluru',
    displayName: 'Bengaluru, Karnataka, India',
    latitude: 12.9719,
    longitude: 77.5937,
    country: 'India',
    admin1: 'Karnataka',
  },
  {
    name: 'Mumbai',
    displayName: 'Mumbai, Maharashtra, India',
    latitude: 19.076,
    longitude: 72.8777,
    country: 'India',
    admin1: 'Maharashtra',
  },
  {
    name: 'Delhi',
    displayName: 'Delhi, Delhi, India',
    latitude: 28.6139,
    longitude: 77.209,
    country: 'India',
    admin1: 'Delhi',
  },
  {
    name: 'London',
    displayName: 'London, England, United Kingdom',
    latitude: 51.5085,
    longitude: -0.1257,
    country: 'United Kingdom',
    admin1: 'England',
  },
  {
    name: 'New York',
    displayName: 'New York, New York, United States',
    latitude: 40.7128,
    longitude: -74.006,
    country: 'United States',
    admin1: 'New York',
  },
  {
    name: 'Tokyo',
    displayName: 'Tokyo, Tokyo, Japan',
    latitude: 35.6895,
    longitude: 139.6917,
    country: 'Japan',
    admin1: 'Tokyo',
  },
];

export function SettingsPage() {
  const {
    mode,
    setActiveTab,
    firebaseStatus,
    deviceHeartbeatStatus,
    heartbeatAgeSeconds,
    firmwareVersion,
    isHardwareReady,
    lastSyncedLabel,
    settings,
    updateSetting,
    setTempUnit,
    setTheme,
    setWeatherLocation,
  } = useSunDry();

  const [cityQuery, setCityQuery] = useState('');
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const [locationErrorMsg, setLocationErrorMsg] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  // Phase 5: Firebase Cloud Messaging Notification State
  const [fcmState, setFcmState] = useState<NotificationState>(notificationService.getState());
  const [fcmSuccessMsg, setFcmSuccessMsg] = useState<string>('');

  useEffect(() => {
    const unsub = notificationService.subscribe((state) => {
      setFcmState(state);
    });
    return unsub;
  }, []);

  const handleEnableFcm = async () => {
    setFcmSuccessMsg('');
    const ok = await notificationService.enableNotifications();
    if (ok) {
      setFcmSuccessMsg('Background rain notifications enabled! You will be alerted when rain is detected.');
      setTimeout(() => setFcmSuccessMsg(''), 6000);
    }
  };

  const handleDisableFcm = async () => {
    setFcmSuccessMsg('');
    const ok = await notificationService.disableNotifications();
    if (ok) {
      setFcmSuccessMsg('Push notifications have been disabled.');
      setTimeout(() => setFcmSuccessMsg(''), 5000);
    }
  };

  const handleTestFcm = async () => {
    await notificationService.sendTestNotification();
  };

  const searchAbortRef = useRef<AbortController | null>(null);

  // Close help modal on Escape
  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen]);

  // Debounced search using Open-Meteo Geocoding API
  useEffect(() => {
    const trimmed = cityQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const results = await searchCities(trimmed, controller.signal);
        setSearchResults(results);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('City search failed:', err);
          setSearchResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [cityQuery]);

  // Real Geolocation using browser navigator.geolocation
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationDenied(true);
      setLocationErrorMsg('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocationDenied(false);
    setLocationErrorMsg('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;

        // Honest coordinates label
        const latStr = `${Math.abs(latitude).toFixed(2)}°${latitude >= 0 ? 'N' : 'S'}`;
        const lonStr = `${Math.abs(longitude).toFixed(2)}°${longitude >= 0 ? 'E' : 'W'}`;
        const honestLabel = `Current Location (${latStr}, ${lonStr})`;

        const locationObj: WeatherLocation = {
          name: 'Current Location',
          displayName: honestLabel,
          latitude,
          longitude,
          isCurrentLocation: true,
        };

        setWeatherLocation(locationObj);
        setLocationDenied(false);
      },
      (err) => {
        setIsLocating(false);
        setLocationDenied(true);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationErrorMsg('Location permission was denied by your browser. Please search and select your city below.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setLocationErrorMsg('Location information is currently unavailable. Please search and select your city below.');
        } else {
          setLocationErrorMsg('Location request timed out. Please search and select your city below.');
        }
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const handleSelectLocation = (loc: WeatherLocation) => {
    setWeatherLocation(loc);
    setCityQuery('');
    setSearchResults([]);
    setLocationDenied(false);
  };

  const firebaseStatusUi = {
    connected: { icon: 'cloud_done', label: 'Firebase Online', tone: 'success' as const, spinning: false },
    connecting: { icon: 'sync', label: 'Connecting...', tone: 'warning' as const, spinning: true },
    disconnected: { icon: 'cloud_off', label: 'Firebase Offline', tone: 'error' as const, spinning: false },
    permission_denied: { icon: 'lock', label: 'Access Denied', tone: 'error' as const, spinning: false },
  }[firebaseStatus];

  const themeCards: Array<{
    value: ThemePreference;
    label: string;
    icon: string;
    previewBg: string;
    previewCard: string;
  }> = [
    {
      value: 'light',
      label: 'Light',
      icon: 'light_mode',
      previewBg: 'bg-[#F6F7F2]',
      previewCard: 'bg-white border-[#D5DDD6]',
    },
    {
      value: 'dark',
      label: 'Dark',
      icon: 'dark_mode',
      previewBg: 'bg-[#0F1411]',
      previewCard: 'bg-[#1C2520] border-[#2A352E]',
    },
    {
      value: 'system',
      label: 'System',
      icon: 'contrast',
      previewBg: 'bg-gradient-to-r from-[#F6F7F2] 50% to-[#0F1411] 50%',
      previewCard: 'bg-white/80 border-[#727D73]/50',
    },
  ];

  return (
    <>
      {/* Header */}
      <header className="flex flex-col gap-1.5">
        <h1 className="font-headline text-page-title text-on-surface">Settings</h1>
        <p className="text-[15px] text-on-surface-variant text-pretty max-w-2xl">
          Manage notifications, weather location, appearance preferences, and device information for your SunDry unit.
        </p>
      </header>

      {/* Balanced 12-Column Desktop Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* ================================================================= */}
        {/* 1. Automation & Protection (6 cols)                               */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Automation and Protection"
          className="lg:col-span-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                    shield
                  </span>
                </div>
                <h2 className="font-headline text-section-title text-on-surface">
                  Automation &amp; Protection
                </h2>
              </div>
              <StatusIndicator
                icon={mode === 'automatic' ? 'auto_mode' : 'touch_app'}
                label={mode === 'automatic' ? 'Automatic' : 'Manual'}
                tone={mode === 'automatic' ? 'success' : 'neutral'}
              />
            </div>

            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2">
              <span className="text-[14px] font-semibold text-on-surface">
                Firmware SunDry V2.3 Logic
              </span>
              <p className="text-[14px] text-on-surface-variant leading-relaxed">
                The ESP32 microcontroller continuously evaluates physical rain and daylight sensors with a 3-second confirmation window.
              </p>
              <ul className="text-[13px] text-on-surface-variant list-disc pl-4 space-y-1">
                <li>Bright and dry: Clothesline extends outdoors.</li>
                <li>Rain detected (bright or dark): Clothesline retracts under protective canopy.</li>
                <li>Dark outside: Clothesline retracts under protective canopy.</li>
              </ul>
            </div>
          </div>

          <div className="pt-3 border-t border-outline-variant/70 flex items-center justify-between gap-3">
            <span className="text-[13px] text-on-surface-variant">
              Switch between Automatic and Manual modes on the Overview controls.
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setActiveTab('overview')}
            >
              Open controls
            </Button>
          </div>
        </SurfaceCard>

        {/* ================================================================= */}
        {/* 2. Notifications (6 cols)                                         */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Notifications"
          className="lg:col-span-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rain-container text-rain flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                    notifications
                  </span>
                </div>
                <h2 className="font-headline text-section-title text-on-surface">Notifications</h2>
              </div>
              <StatusIndicator
                icon={
                  fcmState.isSubscribed
                    ? 'notifications_active'
                    : fcmState.permission === 'denied'
                    ? 'notifications_off'
                    : 'notifications_paused'
                }
                label={
                  fcmState.isSubscribed
                    ? 'Push Active'
                    : fcmState.permission === 'denied'
                    ? 'Blocked'
                    : 'Not Enabled'
                }
                tone={
                  fcmState.isSubscribed
                    ? 'success'
                    : fcmState.permission === 'denied'
                    ? 'error'
                    : 'neutral'
                }
              />
            </div>

            {/* In-app Rain Alert Toggle */}
            <div className="flex items-center justify-between gap-4 py-3 border-y border-outline-variant/70">
              <div className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-on-surface">In-app rain alerts</span>
                <span id="desc-rain-alert" className="text-[13px] text-on-surface-variant">
                  Display high-visibility rain alert banner on Overview when patio rain sensor detects rain.
                </span>
              </div>
              <ToggleSwitch
                checked={settings.rainAlerts}
                describedBy="desc-rain-alert"
                onToggle={() => updateSetting('rainAlerts', !settings.rainAlerts)}
              />
            </div>

            {/* Background Rain Push Notifications (FCM) */}
            <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                    cloud_sync
                  </span>
                  Background Rain Notifications
                </span>
                <span className="text-[12px] font-medium px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">
                  {fcmState.permission === 'granted'
                    ? 'Permission: Granted'
                    : fcmState.permission === 'denied'
                    ? 'Permission: Blocked'
                    : 'Permission: Not Prompted'}
                </span>
              </div>

              <p className="text-[13px] text-on-surface-variant leading-relaxed">
                Get notified when your clothesline detects rainfall, even when SunDry isn&apos;t open.
              </p>

              {/* Status & Feedback Messages */}
              {fcmSuccessMsg && (
                <div className="text-[13px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 p-2.5 rounded-lg font-medium flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  {fcmSuccessMsg}
                </div>
              )}

              {fcmState.error && (
                <div className="text-[13px] text-red-600 dark:text-red-400 bg-red-500/10 p-2.5 rounded-lg font-medium flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]">error</span>
                  {fcmState.error}
                </div>
              )}

              {/* Guidance if permission blocked */}
              {fcmState.permission === 'denied' && (
                <div className="text-[12px] text-on-surface-variant bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg flex flex-col gap-1">
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    Notifications blocked in browser
                  </span>
                  <span>
                    To enable: Click the tune/padlock icon in your browser URL address bar, find Notifications, set to &quot;Allow&quot;, then refresh this page.
                  </span>
                </div>
              )}

              {/* Insecure context warning (if applicable) */}
              {!fcmState.supported && (
                <div className="text-[12px] text-on-surface-variant bg-surface-container p-2.5 rounded-lg">
                  Background notifications require a supported browser (Chrome, Edge, Firefox, Android) and HTTPS or localhost.
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!fcmState.isSubscribed ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon="notifications"
                    disabled={fcmState.loading || fcmState.permission === 'denied'}
                    onClick={handleEnableFcm}
                  >
                    {fcmState.loading ? 'Enabling...' : 'Enable Rain Notifications'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon="notifications_off"
                    disabled={fcmState.loading}
                    onClick={handleDisableFcm}
                  >
                    {fcmState.loading ? 'Disabling...' : 'Disable Notifications'}
                  </Button>
                )}

                {fcmState.permission === 'granted' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon="play_arrow"
                    onClick={handleTestFcm}
                  >
                    Send Test Alert
                  </Button>
                )}
              </div>
            </div>
          </div>
        </SurfaceCard>

        {/* ================================================================= */}
        {/* 3. Weather & Location (7 cols)                                    */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Weather and Location"
          className="lg:col-span-7 flex flex-col gap-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                location_on
              </span>
            </div>
            <div className="flex flex-col">
              <h2 className="font-headline text-section-title text-on-surface">
                Weather &amp; Location
              </h2>
              <span className="text-[13px] text-on-surface-variant">
                Live forecast and drying advice powered by Open-Meteo.
              </span>
            </div>
          </div>

          {/* Current Saved Location */}
          <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-on-surface-variant">
                Current clothesline location
              </span>
              <span className="font-headline text-[17px] font-bold text-on-surface">
                {settings.weatherLocation
                  ? settings.weatherLocation.displayName
                  : 'No location selected'}
              </span>
              {settings.weatherLocation && (
                <span className="text-[12px] text-on-surface-variant tabular-nums">
                  Coordinates: {settings.weatherLocation.latitude.toFixed(4)}°, {settings.weatherLocation.longitude.toFixed(4)}°
                </span>
              )}
              {locationDenied && locationErrorMsg && (
                <span className="text-[13px] text-warning font-medium pt-0.5">
                  {locationErrorMsg}
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon="my_location"
              spinningIcon={isLocating}
              disabled={isLocating}
              onClick={handleUseCurrentLocation}
            >
              {isLocating ? 'Locating...' : 'Use current location'}
            </Button>
          </div>

          {/* Search & Select City */}
          <div className="flex flex-col gap-2.5">
            <label htmlFor="city-search-input" className="text-[14px] font-semibold text-on-surface flex items-center justify-between">
              <span>Search city</span>
              {isSearching && (
                <span className="text-[12px] text-on-surface-variant flex items-center gap-1 font-normal">
                  <span className="material-symbols-outlined text-[14px] animate-spin">sync</span>
                  Searching...
                </span>
              )}
            </label>
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px] pointer-events-none">
                search
              </span>
              <input
                id="city-search-input"
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Search city (e.g. Bengaluru, Mumbai, London, New York)"
                className="w-full rounded-xl border border-outline-variant bg-surface text-on-surface text-[14px] pl-10 pr-4 py-2.5 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {/* Live Search Suggestions from Open-Meteo Geocoding */}
            {searchResults.length > 0 && (
              <div className="flex flex-col gap-1.5 p-2 rounded-xl bg-surface-container-low border border-outline-variant max-h-56 overflow-y-auto">
                {searchResults.map((res, i) => (
                  <button
                    key={`${res.displayName}-${i}`}
                    type="button"
                    onClick={() => handleSelectLocation(res)}
                    className="flex items-center justify-between p-2.5 rounded-lg text-left hover:bg-surface-container transition-colors cursor-pointer"
                  >
                    <div className="flex flex-col">
                      <span className="text-[14px] font-semibold text-on-surface">
                        {res.name}
                      </span>
                      <span className="text-[12px] text-on-surface-variant">
                        {res.admin1 ? `${res.admin1}, ` : ''}{res.country ?? ''}
                      </span>
                    </div>
                    <span className="text-[12px] text-on-surface-variant tabular-nums">
                      {res.latitude.toFixed(2)}°, {res.longitude.toFixed(2)}°
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick-Select Suggestions */}
            <div className="flex flex-col gap-1.5 pt-1">
              <span className="text-[12px] font-medium text-on-surface-variant">
                Quick select cities:
              </span>
              <div className="flex flex-wrap gap-2">
                {QUICK_CITIES.map((city) => {
                  const active =
                    settings.weatherLocation?.name === city.name ||
                    settings.weatherLocation?.displayName === city.displayName;
                  return (
                    <button
                      key={city.name}
                      type="button"
                      onClick={() => handleSelectLocation(city)}
                      className={`px-3 py-1.5 rounded-xl text-[12.5px] font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container-low border border-outline-variant text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      {city.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Physical Location Explanation */}
            <p className="text-[12.5px] text-on-surface-variant/90 leading-relaxed pt-1">
              The selected weather location should correspond to your physical clothesline location so weather forecasts and drying windows accurately advise your outdoor line drying.
            </p>
          </div>

          {/* Temperature Unit Preference */}
          <div className="pt-4 border-t border-outline-variant/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-semibold text-on-surface">Temperature unit</span>
              <span className="text-[13px] text-on-surface-variant">
                Choose Celsius or Fahrenheit for weather readings.
              </span>
            </div>
            <SegmentedControl
              ariaLabel="Temperature unit"
              value={settings.tempUnit}
              onChange={setTempUnit}
              options={[
                { value: 'C', label: 'Celsius (°C)' },
                { value: 'F', label: 'Fahrenheit (°F)' },
              ]}
            />
          </div>
        </SurfaceCard>

        {/* ================================================================= */}
        {/* 4. Appearance (5 cols)                                            */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Appearance"
          className="lg:col-span-5 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-night-container text-night flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                  palette
                </span>
              </div>
              <div className="flex flex-col">
                <h2 className="font-headline text-section-title text-on-surface">Appearance</h2>
                <span className="text-[13px] text-on-surface-variant">
                  Select your preferred interface theme.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Theme preference">
              {themeCards.map((item) => {
                const selected = settings.theme === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(item.value)}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-2.5 cursor-pointer transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                      selected
                        ? 'border-primary bg-primary-container/45 ring-2 ring-primary/25'
                        : 'border-outline-variant bg-surface-container-low/60 hover:bg-surface-container'
                    }`}
                  >
                    <div
                      className={`h-14 w-full rounded-lg border border-outline-variant/60 p-2 flex flex-col justify-end ${item.previewBg}`}
                      aria-hidden="true"
                    >
                      <div className={`h-5 w-full rounded border ${item.previewCard}`} />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`material-symbols-outlined text-[17px] ${
                          selected ? 'text-primary' : 'text-on-surface-variant'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span
                        className={`text-[13px] font-semibold ${
                          selected ? 'text-on-surface' : 'text-on-surface-variant'
                        }`}
                      >
                        {item.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[13px] text-on-surface-variant pt-3 border-t border-outline-variant/70">
            System mode automatically matches your device operating system theme.
          </p>
        </SurfaceCard>

        {/* ================================================================= */}
        {/* 5. Device & Connection (6 cols)                                   */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Device and Connection"
          className="lg:col-span-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                    router
                  </span>
                </div>
                <h2 className="font-headline text-section-title text-on-surface">
                  Device &amp; Connection
                </h2>
              </div>
              <StatusIndicator
                icon={firebaseStatusUi.icon}
                label={firebaseStatusUi.label}
                tone={firebaseStatusUi.tone}
                spinning={firebaseStatusUi.spinning}
              />
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                <dt className="text-[12px] font-medium text-on-surface-variant">Device Name</dt>
                <dd className="text-[15px] font-semibold text-on-surface">Patio SunDry</dd>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                <dt className="text-[12px] font-medium text-on-surface-variant">Firmware Version</dt>
                <dd className="text-[15px] font-semibold text-on-surface tabular-nums">
                  {firmwareVersion} (Active)
                </dd>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                <dt className="text-[12px] font-medium text-on-surface-variant">Device Heartbeat</dt>
                <dd className="text-[14px] font-medium text-on-surface tabular-nums">
                  {deviceHeartbeatStatus === 'online'
                    ? `Online (${heartbeatAgeSeconds ?? 0}s ago)`
                    : deviceHeartbeatStatus === 'delayed'
                    ? `Delayed (${heartbeatAgeSeconds ?? 0}s ago)`
                    : deviceHeartbeatStatus === 'offline'
                    ? `Offline (${heartbeatAgeSeconds ?? 0}s ago)`
                    : deviceHeartbeatStatus === 'unknown'
                    ? 'Unknown (Awaiting heartbeat)'
                    : 'Connection Unavailable'}
                </dd>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-0.5">
                <dt className="text-[12px] font-medium text-on-surface-variant">Firebase Realtime DB</dt>
                <dd className="text-[14px] font-medium text-on-surface truncate">
                  smart-clothesline-a3c1b
                </dd>
              </div>
              <div className="sm:col-span-2 p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3">
                <dt className="text-[12px] font-medium text-on-surface-variant">
                  Last Firebase Update Received
                </dt>
                <dd className="text-[14px] font-semibold text-on-surface tabular-nums">
                  {lastSyncedLabel}
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-outline-variant/70 flex items-center justify-between text-[13px] text-on-surface-variant">
            <span>Website connection monitored via Firebase .info/connected</span>
            <StatusIndicator
              icon={
                deviceHeartbeatStatus === 'online'
                  ? 'check_circle'
                  : deviceHeartbeatStatus === 'delayed'
                  ? 'hourglass_top'
                  : deviceHeartbeatStatus === 'offline'
                  ? 'cloud_off'
                  : 'help_outline'
              }
              label={
                deviceHeartbeatStatus === 'online'
                  ? `Hardware Heartbeat: Active (${heartbeatAgeSeconds ?? 0}s)`
                  : deviceHeartbeatStatus === 'delayed'
                  ? `Hardware Heartbeat: Delayed (${heartbeatAgeSeconds ?? 0}s)`
                  : deviceHeartbeatStatus === 'offline'
                  ? 'Hardware Heartbeat: Offline'
                  : 'Hardware Heartbeat: Unknown'
              }
              tone={
                deviceHeartbeatStatus === 'online'
                  ? 'success'
                  : deviceHeartbeatStatus === 'delayed'
                  ? 'warning'
                  : deviceHeartbeatStatus === 'offline'
                  ? 'error'
                  : 'neutral'
              }
            />
          </div>
        </SurfaceCard>

        {/* ================================================================= */}
        {/* 6. Account & About (6 cols)                                       */}
        {/* ================================================================= */}
        <SurfaceCard
          as="section"
          aria-label="Account and About"
          className="lg:col-span-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                  info
                </span>
              </div>
              <h2 className="font-headline text-section-title text-on-surface">
                Account &amp; About
              </h2>
            </div>

            <dl className="flex flex-col divide-y divide-outline-variant/70">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[14px] text-on-surface-variant">Product</dt>
                <dd className="text-[14px] font-semibold text-on-surface">
                  SunDry Smart Automatic Clothesline
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[14px] text-on-surface-variant">Firmware version</dt>
                <dd className="text-[14px] font-semibold text-on-surface tabular-nums">{firmwareVersion}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[14px] text-on-surface-variant">Application version</dt>
                <dd className="text-[14px] font-semibold text-on-surface tabular-nums">v1.4.0</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[14px] text-on-surface-variant">Weather API Provider</dt>
                <dd className="text-[14px] font-semibold text-on-surface">
                  Open-Meteo (open-meteo.com)
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[14px] text-on-surface-variant">Profile &amp; preferences</dt>
                <dd className="text-[14px] font-semibold text-on-surface">Stored locally in browser</dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-outline-variant/70 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-on-surface-variant">
              Need assistance with sensors or automatic protection?
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon="help"
              onClick={() => setHelpOpen(true)}
            >
              Help &amp; Support
            </Button>
          </div>
        </SurfaceCard>
      </div>

      {/* Help & Support Dialog */}
      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHelpOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
        >
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-lg w-full p-6 shadow-elevated flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h3 id="help-dialog-title" className="font-headline text-[20px] font-bold text-on-surface">
                SunDry Help &amp; Support
              </h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close help dialog"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-3 text-[14px] text-on-surface-variant leading-relaxed">
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant">
                <p className="font-semibold text-on-surface">How does automatic protection operate?</p>
                <p className="mt-1">
                  In Automatic mode, the ESP32 firmware monitors built-in rain and daylight sensors with a 3-second confirmation window before issuing servo movement.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant">
                <p className="font-semibold text-on-surface">Do weather forecasts move the clothesline?</p>
                <p className="mt-1">
                  No. Forecasts power the Smart Drying Assistant and local weather outlook only. Physical servo commands are generated solely by patio sensors or your direct manual controls.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant">
                <p className="font-semibold text-on-surface">How is rain detected?</p>
                <p className="mt-1">
                  The physical patio rain sensor connected to the ESP32 continuously detects moisture and triggers instant automatic clothesline retraction regardless of weather forecasts.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="button" variant="primary" size="sm" onClick={() => setHelpOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
