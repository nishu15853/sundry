import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { calculateBestDryingWindow, evaluateDryingAdvice } from '../services/dryingAdvisorService';
import { iotService, IoTDeviceState } from '../services/firebaseIoTService';
import { fetchForecast } from '../services/weatherService';
import {
  CommandFeedbackState,
  ConnectionState,
  DeviceHeartbeatStatus,
  DeviceStatus,
  DryingRecommendation,
  ESP32DeviceData,
  FirebaseStatus,
  ForecastData,
  ForecastStatus,
  LineStatus,
  NavTab,
  OperatingMode,
  SunDrySettings,
  TempUnit,
  ThemePreference,
  WeatherLocation,
} from '../types/sundry';

const STORAGE_KEY = 'sundry_settings_v3';

const DEFAULT_SETTINGS: SunDrySettings = {
  rainAlerts: true,
  location: '',
  weatherLocation: null,
  tempUnit: 'C',
  theme: 'light',
};

function loadInitialSettings(): SunDrySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SunDrySettings>;
    return {
      rainAlerts: typeof parsed.rainAlerts === 'boolean' ? parsed.rainAlerts : DEFAULT_SETTINGS.rainAlerts,
      location: typeof parsed.location === 'string' ? parsed.location : '',
      weatherLocation:
        parsed.weatherLocation && typeof parsed.weatherLocation.latitude === 'number'
          ? parsed.weatherLocation
          : null,
      tempUnit: parsed.tempUnit === 'F' || parsed.tempUnit === 'C' ? parsed.tempUnit : 'C',
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface SunDryContextValue {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;

  // Real-time IoT Device & Sensor State
  mode: OperatingMode;
  rawMode: 'AUTO' | 'MANUAL' | null;
  rawCommand: 'OPEN' | 'CLOSE' | 'NONE' | null;
  setMode: (mode: OperatingMode) => Promise<void>;
  rainDetected: boolean | null;
  isDaylight: boolean | null;
  isRaining: boolean;
  isBright: boolean;
  firebaseStatus: FirebaseStatus;
  isLiveSensorReading: boolean;
  deviceStatus: DeviceStatus;
  deviceHeartbeatStatus: DeviceHeartbeatStatus;
  heartbeatAgeSeconds: number | null;
  firmwareVersion: string;
  isHardwareReady: boolean;
  connection: ConnectionState;
  lineStatus: LineStatus;
  lastSyncedLabel: string;
  initialDataLoaded: boolean;
  permissionDenied: boolean;
  permissionDeniedPath: string | null;
  currentBrowserUid: string | null;
  retryFirebaseConnection: () => Promise<void>;
  error: Error | null;

  // Manual Controls & Feedback
  commandFeedback: CommandFeedbackState;
  executeManualCommand: (action: 'open' | 'protect') => Promise<void>;
  rainModalOpen: boolean;
  setRainModalOpen: (open: boolean) => void;
  handleManualAction: (action: 'open' | 'protect') => void;
  canReverseMovement: boolean;
  isManualControlAllowed: boolean;

  // Live Open-Meteo Weather Forecast State
  forecastStatus: ForecastStatus;
  forecastData: ForecastData | null;
  refreshForecast: () => void;

  // Intelligent Smart Drying Recommendation
  dryingRecommendation: DryingRecommendation;

  // User Settings & Location
  settings: SunDrySettings;
  updateSetting: <K extends keyof SunDrySettings>(key: K, value: SunDrySettings[K]) => void;
  setTempUnit: (unit: TempUnit) => void;
  setTheme: (theme: ThemePreference) => void;
  setWeatherLocation: (location: WeatherLocation) => void;
}

const SunDryContext = createContext<SunDryContextValue | null>(null);

export function SunDryProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [settings, setSettings] = useState<SunDrySettings>(loadInitialSettings);

  // Real-time IoT State from Firebase Realtime Database
  const [iotState, setIotState] = useState<IoTDeviceState>(() => iotService.getState());

  // 1-Second Heartbeat Engine for precise device freshness
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [commandFeedback, setCommandFeedback] = useState<CommandFeedbackState>({
    status: 'idle',
    message: '',
  });
  const [rainModalOpen, setRainModalOpen] = useState<boolean>(false);

  // Pending command tracking for multi-stage acknowledgement & timeout
  const pendingCommandRef = useRef<{
    id: string;
    command: 'OPEN' | 'CLOSE';
    targetServoStatus: 'OPEN' | 'PROTECTED';
    targetIntermediateStatus: 'OPENING' | 'CLOSING';
    stage: 'SUBMITTED' | 'CONSUMED' | 'CONFIRMED';
    timestamp: number;
    timeoutId: ReturnType<typeof setTimeout>;
    seenTargetInDb: boolean;
  } | null>(null);

  // Live Open-Meteo Forecast State
  const [forecastStatus, setForecastStatus] = useState<ForecastStatus>(
    settings.weatherLocation ? 'loading' : 'no_location'
  );
  const [forecastData, setForecastData] = useState<ForecastData | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // 1. Subscribe to real Firebase Realtime Database updates
  useEffect(() => {
    const unsubscribe = iotService.subscribe((newState) => {
      setIotState(newState);

      // Check if pending command was processed by ESP32 hardware
      if (pendingCommandRef.current) {
        const pending = pendingCommandRef.current;
        const currentCmd = newState.control?.command;
        const currentServoStatus = newState.servo?.status;

        // Requirement 4: Track when target command is observed written to Firebase RTDB
        if (currentCmd === pending.command) {
          pending.seenTargetInDb = true;
        }

        // Requirement 5: Stage 2 - Probable command consumption / Hardware pickup
        // Do NOT interpret an initial NONE value as success: seenTargetInDb must be true, or servo is actively moving!
        const isHardwareMoving = currentServoStatus === pending.targetIntermediateStatus;
        const isConsumedByEsp32 = pending.seenTargetInDb && currentCmd === 'NONE';

        if (pending.stage === 'SUBMITTED' && (isHardwareMoving || isConsumedByEsp32)) {
          pending.stage = 'CONSUMED';
          setCommandFeedback({
            status: 'loading',
            message:
              pending.command === 'OPEN'
                ? 'Command acknowledged by ESP32. Clothesline is opening...'
                : 'Command acknowledged by ESP32. Clothesline is closing...',
          });
        }

        // Requirement 5: Stage 3 - Reported servo target position reached (Confirmed)
        const isConfirmed = currentServoStatus === pending.targetServoStatus;
        if (isConfirmed) {
          clearTimeout(pending.timeoutId);
          pendingCommandRef.current = null;
          setCommandFeedback({
            status: 'success',
            message:
              pending.command === 'OPEN'
                ? 'Clothesline extended outdoors (Position verified: 180°).'
                : 'Clothes safely moved under protective shelter (Position verified: 95°).',
          });

          // Auto-clear success message after 5 seconds
          setTimeout(() => {
            setCommandFeedback((prev) => (prev.status === 'success' ? { status: 'idle', message: '' } : prev));
          }, 5000);
        }
      } else {
        // Auto-clear outdated timeout error when device subsequently reports matching position
        const currentServoStatus = newState.servo?.status;
        if (currentServoStatus === 'OPEN' || currentServoStatus === 'PROTECTED') {
          setCommandFeedback((prev) => {
            if (
              prev.status === 'error' &&
              (prev.message.includes('not acknowledged yet') || prev.message.includes('did not confirm'))
            ) {
              return { status: 'idle', message: '' };
            }
            return prev;
          });
        }
      }
    });

    return () => {
      unsubscribe();
      if (pendingCommandRef.current) {
        clearTimeout(pendingCommandRef.current.timeoutId);
        pendingCommandRef.current = null;
      }
    };
  }, []);

  // 2. Sync theme with <html> class
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // 3. Persist settings locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  // 4. Map real Firebase status to UI types
  const rainDetected = iotState.sensor ? iotState.sensor.rainDetected : null;
  const isDaylight = iotState.sensor ? iotState.sensor.isDaylight : null;

  // Convenience booleans (never true if data is missing or null)
  const isRaining = rainDetected === true;
  const isBright = isDaylight === true;

  // Map real ESP32 servo status directly - NEVER simulate or override with local algorithms!
  let lineStatus: LineStatus = 'Unavailable';
  if (iotState.servo) {
    switch (iotState.servo.status) {
      case 'OPEN':
        lineStatus = 'Open';
        break;
      case 'PROTECTED':
        lineStatus = 'Protected';
        break;
      case 'OPENING':
        lineStatus = 'Opening';
        break;
      case 'CLOSING':
        lineStatus = 'Closing';
        break;
    }
  }

  // Operating mode directly from Firebase
  const rawMode = iotState.control?.mode ?? null;
  const rawCommand = iotState.control?.command ?? null;
  const mode: OperatingMode = rawMode === 'MANUAL' ? 'manual' : 'automatic';

  // Firebase connection status vs Device status
  let firebaseStatus: FirebaseStatus = 'connecting';
  if (iotState.permissionDenied) {
    firebaseStatus = 'permission_denied';
  } else if (!iotState.initialDataLoaded) {
    firebaseStatus = 'connecting';
  } else if (!iotState.firebaseConnected) {
    firebaseStatus = 'disconnected';
  } else {
    firebaseStatus = 'connected';
  }

  // Real Hardware Heartbeat Engine (SunDry V2.4)
  // Computes precise age using server-time-offset adjusted clock
  const lastSeen = iotState.device?.lastSeen;
  const estimatedServerTime = nowMs + (iotState.serverTimeOffset || 0);
  const heartbeatAgeSeconds =
    typeof lastSeen === 'number' && !isNaN(lastSeen) && lastSeen > 0
      ? Math.max(0, Math.round((estimatedServerTime - lastSeen) / 1000))
      : null;

  let deviceHeartbeatStatus: DeviceHeartbeatStatus = 'unknown';
  if (firebaseStatus !== 'connected') {
    deviceHeartbeatStatus = 'connection_unavailable';
  } else if (heartbeatAgeSeconds === null) {
    deviceHeartbeatStatus = 'unknown';
  } else if (heartbeatAgeSeconds < 20) {
    deviceHeartbeatStatus = 'online';
  } else if (heartbeatAgeSeconds < 40) {
    deviceHeartbeatStatus = 'delayed';
  } else {
    deviceHeartbeatStatus = 'offline';
  }

  // Requirement 7: Verified live readings require active Firebase connection AND ESP32 device strictly ONLINE
  const isLiveSensorReading =
    firebaseStatus === 'connected' &&
    iotState.initialDataLoaded &&
    !iotState.permissionDenied &&
    deviceHeartbeatStatus === 'online';

  // Requirement 1 & 2: Hardware commands & mode changes permitted ONLY when ESP32 heartbeat is strictly Online
  const isHardwareReady = deviceHeartbeatStatus === 'online';

  const deviceStatus: DeviceStatus = isHardwareReady
    ? 'verified'
    : deviceHeartbeatStatus === 'offline'
    ? 'offline'
    : 'unknown';

  const firmwareVersion = iotState.device?.firmwareVersion
    ? `SunDry V${iotState.device.firmwareVersion}`
    : 'SunDry V2.4';

  const connection: ConnectionState =
    firebaseStatus === 'connected'
      ? 'connected'
      : firebaseStatus === 'connecting'
      ? 'connecting'
      : 'disconnected';

  // Last update timestamp: strictly honest browser reception time
  const lastSyncedLabel = iotState.lastUpdateReceived
    ? `Updated ${iotState.lastUpdateReceived.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}`
    : !iotState.initialDataLoaded
    ? 'Connecting...'
    : 'Awaiting data';

  // Controls feasibility rules: disable new commands if device is not strictly Online
  const isManualControlAllowed =
    firebaseStatus === 'connected' &&
    rawMode === 'MANUAL' &&
    deviceHeartbeatStatus === 'online' &&
    !pendingCommandRef.current;

  // Allow manual reversal during movement when the previous command has already been consumed
  const canReverseMovement =
    firebaseStatus === 'connected' &&
    rawMode === 'MANUAL' &&
    deviceHeartbeatStatus === 'online' &&
    (lineStatus === 'Opening' || lineStatus === 'Closing') &&
    rawCommand === 'NONE';

  // Real Control Action: Mode Change
  const setMode = useCallback(
    async (nextMode: OperatingMode) => {
      // Requirement 6: Clear prior pending command timers and errors
      if (pendingCommandRef.current) {
        clearTimeout(pendingCommandRef.current.timeoutId);
        pendingCommandRef.current = null;
      }

      // Requirement 1 & 2: Operating mode changes permitted ONLY when ESP32 heartbeat is strictly Online
      if (deviceHeartbeatStatus !== 'online') {
        setCommandFeedback({
          status: 'error',
          message: `Operating mode cannot be changed while clothesline is ${deviceHeartbeatStatus.replace('_', ' ')}. ESP32 must be Online.`,
        });
        return;
      }

      const targetMode = nextMode === 'automatic' ? 'AUTO' : 'MANUAL';
      setCommandFeedback({
        status: 'loading',
        message: `Switching to ${nextMode === 'automatic' ? 'Automatic' : 'Manual'} mode...`,
      });

      try {
        await iotService.setOperatingMode(targetMode);
        setCommandFeedback({
          status: 'success',
          message: `Mode updated to ${nextMode === 'automatic' ? 'Automatic' : 'Manual'}.`,
        });
        setTimeout(() => {
          setCommandFeedback((prev) => (prev.status === 'success' ? { status: 'idle', message: '' } : prev));
        }, 3500);
      } catch (err) {
        console.error('Failed to change operating mode:', err);
        setCommandFeedback({
          status: 'error',
          message: 'Failed to update operating mode. Check database permissions and connection.',
        });
      }
    },
    [deviceHeartbeatStatus]
  );

  // Real Control Action: Manual Movement Command
  const executeManualCommand = useCallback(
    async (action: 'open' | 'protect') => {
      const targetCmd = action === 'open' ? 'OPEN' : 'CLOSE';
      const targetServoStatus = action === 'open' ? 'OPEN' : 'PROTECTED';
      const targetIntermediateStatus = action === 'open' ? 'OPENING' : 'CLOSING';

      // Requirement 6: Clear prior timers and errors immediately so they don't interfere with new command
      if (pendingCommandRef.current) {
        clearTimeout(pendingCommandRef.current.timeoutId);
        pendingCommandRef.current = null;
      }

      // Requirement 1 & 2: Only allow commands when ESP32 is strictly ONLINE
      if (deviceHeartbeatStatus !== 'online') {
        setCommandFeedback({
          status: 'error',
          message: `Hardware command paused: Patio clothesline is ${deviceHeartbeatStatus.replace('_', ' ')}. ESP32 must be Online.`,
        });
        return;
      }

      // Requirement 3: Remove automatic switching to Manual mode. Users must explicitly select Manual mode!
      if (rawMode !== 'MANUAL' || mode !== 'manual') {
        setCommandFeedback({
          status: 'error',
          message: 'Manual command rejected: Clothesline is in Automatic mode. Please switch to Manual mode first.',
        });
        return;
      }

      // Already in target position guard: prevent false timeouts and redundant moves
      if (action === 'open' && (lineStatus === 'Open' || iotState.servo?.status === 'OPEN')) {
        setCommandFeedback({
          status: 'success',
          message: 'Clothesline is already extended outdoors (Position verified: 180°).',
        });
        setTimeout(() => {
          setCommandFeedback((prev) => (prev.status === 'success' ? { status: 'idle', message: '' } : prev));
        }, 3000);
        return;
      }

      if (action === 'protect' && (lineStatus === 'Protected' || iotState.servo?.status === 'PROTECTED')) {
        setCommandFeedback({
          status: 'success',
          message: 'Clothesline is already stowed under protective shelter (Position verified: 95°).',
        });
        setTimeout(() => {
          setCommandFeedback((prev) => (prev.status === 'success' ? { status: 'idle', message: '' } : prev));
        }, 3000);
        return;
      }

      setCommandFeedback({
        status: 'loading',
        message:
          action === 'open'
            ? 'Submitting Open command to Firebase...'
            : 'Submitting Protect command to Firebase...',
      });

      const commandId = `${targetCmd}-${Date.now()}`;

      // 15-second hardware command timeout
      const timeoutId = setTimeout(() => {
        if (pendingCommandRef.current?.id === commandId) {
          const currentStage = pendingCommandRef.current.stage;
          pendingCommandRef.current = null;
          setCommandFeedback({
            status: 'error',
            message:
              currentStage === 'CONSUMED'
                ? 'Command acknowledged by ESP32, but clothesline movement did not confirm within 15 seconds. Check physical hardware.'
                : 'Command submitted to Firebase, but device has not acknowledged yet. Ensure ESP32 is powered and connected.',
          });
        }
      }, 15000);

      pendingCommandRef.current = {
        id: commandId,
        command: targetCmd,
        targetServoStatus,
        targetIntermediateStatus,
        stage: 'SUBMITTED',
        timestamp: Date.now(),
        timeoutId,
        seenTargetInDb: false,
      };

      try {
        await iotService.sendControlCommand(targetCmd);
        // Requirement 5: Stage 1 verified - Firebase command submission successful
        setCommandFeedback({
          status: 'loading',
          message: 'Command submitted to Firebase. Awaiting ESP32 hardware pickup...',
        });
      } catch (err) {
        clearTimeout(timeoutId);
        pendingCommandRef.current = null;
        console.error('Failed to send control command:', err);
        setCommandFeedback({
          status: 'error',
          message: 'Failed to submit command to Firebase. Check network and permissions.',
        });
      }
    },
    [deviceHeartbeatStatus, rawMode, mode, lineStatus, iotState.servo?.status]
  );

  const handleManualAction = useCallback(
    (action: 'open' | 'protect') => {
      // Require confirmation if opening while physical sensor detects active rain
      if (action === 'open' && isRaining) {
        setRainModalOpen(true);
        return;
      }
      executeManualCommand(action);
    },
    [isRaining, executeManualCommand]
  );

  // 5. Open-Meteo Weather Forecast Loading Logic
  const loadWeatherForecast = useCallback(
    async (location: WeatherLocation | null, forceRefresh = false) => {
      if (!location) {
        setForecastStatus('no_location');
        setForecastData(null);
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setForecastStatus((prev) => (prev === 'ready' && !forceRefresh ? 'ready' : 'loading'));

      try {
        const rawForecast = await fetchForecast(location, {
          forceRefresh,
          signal: controller.signal,
        });

        // Calculate and attach genuine drying window from upcoming 24h
        const recWindow = calculateBestDryingWindow(rawForecast.hourly);
        const completeData: ForecastData = {
          ...rawForecast,
          recommendedWindow: recWindow,
        };

        setForecastData(completeData);
        setForecastStatus(completeData.isStale ? 'stale' : 'ready');
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.error('Failed to fetch Open-Meteo weather forecast:', err);
        setForecastStatus(!navigator.onLine ? 'offline' : 'error');
      }
    },
    []
  );

  // Fetch forecast when location changes
  useEffect(() => {
    loadWeatherForecast(settings.weatherLocation);
  }, [settings.weatherLocation, loadWeatherForecast]);

  // Automatic weather refresh every 15 minutes while app is active
  useEffect(() => {
    if (!settings.weatherLocation) return;
    const interval = setInterval(() => {
      loadWeatherForecast(settings.weatherLocation, true);
    }, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [settings.weatherLocation, loadWeatherForecast]);

  const refreshForecast = useCallback(() => {
    if (settings.weatherLocation) {
      loadWeatherForecast(settings.weatherLocation, true);
    }
  }, [settings.weatherLocation, loadWeatherForecast]);

  // 6. Intelligent Smart Drying Recommendation (Answers: "Should I hang my clothes outside right now?")
  const dryingRecommendation = useMemo(() => {
    return evaluateDryingAdvice({
      rainDetected,
      isDaylight,
      isLive: isLiveSensorReading,
      forecastData,
    });
  }, [rainDetected, isDaylight, isLiveSensorReading, forecastData]);

  // 7. Settings Handlers
  const updateSetting = useCallback(
    <K extends keyof SunDrySettings>(key: K, value: SunDrySettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const setTempUnit = useCallback((unit: TempUnit) => {
    setSettings((prev) => ({ ...prev, tempUnit: unit }));
  }, []);

  const setTheme = useCallback((theme: ThemePreference) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const setWeatherLocation = useCallback((location: WeatherLocation) => {
    setSettings((prev) => ({
      ...prev,
      weatherLocation: location,
      location: location.displayName,
    }));
  }, []);

  return (
    <SunDryContext.Provider
      value={{
        activeTab,
        setActiveTab,
        mode,
        rawMode,
        rawCommand,
        setMode,
        rainDetected,
        isDaylight,
        isRaining,
        isBright,
        firebaseStatus,
        isLiveSensorReading,
        deviceStatus,
        deviceHeartbeatStatus,
        heartbeatAgeSeconds,
        firmwareVersion,
        isHardwareReady,
        connection,
        lineStatus,
        lastSyncedLabel,
        initialDataLoaded: iotState.initialDataLoaded,
        permissionDenied: iotState.permissionDenied,
        permissionDeniedPath: iotState.permissionDeniedPath,
        currentBrowserUid: iotState.currentBrowserUid,
        retryFirebaseConnection: () => iotService.retryConnection(),
        error: iotState.error,
        commandFeedback,
        executeManualCommand,
        rainModalOpen,
        setRainModalOpen,
        handleManualAction,
        canReverseMovement,
        isManualControlAllowed,
        forecastStatus,
        forecastData,
        refreshForecast,
        dryingRecommendation,
        settings,
        updateSetting,
        setTempUnit,
        setTheme,
        setWeatherLocation,
      }}
    >
      {children}
    </SunDryContext.Provider>
  );
}

export function useSunDry() {
  const ctx = useContext(SunDryContext);
  if (!ctx) {
    throw new Error('useSunDry must be used within a SunDryProvider');
  }
  return ctx;
}
