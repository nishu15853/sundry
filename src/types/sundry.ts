export type NavTab = 'overview' | 'settings';

export type OperatingMode = 'automatic' | 'manual';
export type FirebaseStatus = 'connected' | 'connecting' | 'disconnected' | 'permission_denied';
export type DeviceStatus = 'unknown' | 'verified' | 'offline';
export type DeviceHeartbeatStatus =
  | 'online'
  | 'delayed'
  | 'offline'
  | 'unknown'
  | 'connection_unavailable';
export type ConnectionState = 'connected' | 'connecting' | 'stale' | 'disconnected';
export type LineStatus = 'Open' | 'Protected' | 'Opening' | 'Closing' | 'Unavailable';

export interface ESP32DeviceData {
  firmwareVersion?: string;
  lastSeen?: number;
}

export type ForecastStatus = 'ready' | 'loading' | 'stale' | 'offline' | 'error' | 'no_location';
export type TempUnit = 'C' | 'F';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface WeatherLocation {
  name: string;             // e.g. "Bengaluru"
  displayName: string;      // e.g. "Bengaluru, Karnataka, India"
  latitude: number;
  longitude: number;
  timezone?: string;
  country?: string;
  admin1?: string;
  isCurrentLocation?: boolean;
}

export interface HourlyForecastItem {
  timeISO: string;
  label: string;            // e.g. "12 PM"
  isNight: boolean;
  pop: number | null;       // 0 - 100%, or null when unavailable (never defaulted to 0)
  precipitationMm: number | null;
  cond: string;             // Weather description
  icon: string;             // Material symbol icon name
  tempC: number;
  weatherCode: number;
  isTomorrow?: boolean;
  dayLabel?: string;        // e.g. "Today" or "Tomorrow"
}

export interface RecommendedWindow {
  startIdx: number;
  endIdx: number;
  startTime: string;        // e.g. "1:00 PM"
  endTime: string;          // e.g. "5:00 PM"
  label: string;            // e.g. "1:00 PM – 5:00 PM"
  durationHours: number;
  durationNote: string;     // e.g. "4 hrs sunny dry stretch"
  maxPop: number;           // maximum precipitation probability in window
  isTomorrow: boolean;
  summaryHeadline: string;  // e.g. "Good conditions for drying until 5:00 PM."
}

export interface ForecastData {
  location: WeatherLocation;
  updatedAtTime: string;    // e.g. "11:45 AM"
  updatedAtLabel: string;   // e.g. "Updated at 11:45 AM"
  isCached: boolean;
  isStale: boolean;
  currentTempC: number;
  currentCondition: string;
  currentIcon: string;
  currentIsDay: boolean;
  currentWeatherCode: number;
  currentRainChance: number | null;
  currentPrecipitationMm: number | null;
  minTempC: number;
  maxTempC: number;
  sunriseTime: string;      // e.g. "6:23 AM"
  sunsetTime: string;       // e.g. "5:50 PM"
  nextRainText: string;     // e.g. "Rain expected at 4 PM" or "None expected (24h)"
  recommendedWindow: RecommendedWindow | null;
  hourly: HourlyForecastItem[]; // 24 upcoming hours starting from current hour
}

export type DryingVerdict =
  | 'do_not_hang'
  | 'wait_daylight'
  | 'excellent'
  | 'caution'
  | 'not_recommended'
  | 'limited_info'
  | 'sensor_unavailable';

export interface DryingRecommendation {
  verdict: DryingVerdict;
  cardTone: 'primary' | 'warning' | 'rain' | 'night' | 'subtle';
  iconBox: string;
  icon: string;
  verdictLabel: string;
  verdictTone: 'success' | 'warning' | 'rain' | 'night' | 'neutral';
  stateTitle: string;
  headline: string;
  explanation: string;
  recommendedWindow: RecommendedWindow | null;
}

export interface SunDrySettings {
  rainAlerts: boolean;
  location: string;
  weatherLocation: WeatherLocation | null;
  tempUnit: TempUnit;
  theme: ThemePreference;
}

export interface CommandFeedbackState {
  status: 'idle' | 'loading' | 'success' | 'error';
  message: string;
}
