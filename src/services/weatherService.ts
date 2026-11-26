/**
 * Weather Service for SunDry IoT Smart Clothesline
 * Powered by Open-Meteo Free APIs (https://open-meteo.com)
 * Non-commercial use, no API key required.
 */

import { ForecastData, HourlyForecastItem, TempUnit, WeatherLocation } from '../types/sundry';

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache TTL
const CACHE_PREFIX = 'sundry_forecast_cache_';

// In-flight request tracking to prevent duplicate concurrent API requests
const inFlightRequests = new Map<string, Promise<ForecastData>>();

/**
 * Maps WMO Weather Interpretation Codes to human readable descriptions and Material Symbols icons
 * Reference: WMO Code Table 4677 & Open-Meteo Documentation
 */
export function getWmoWeatherInfo(code: number, isDay = true): { description: string; icon: string } {
  switch (code) {
    case 0:
      return {
        description: isDay ? 'Clear sky' : 'Clear night',
        icon: isDay ? 'wb_sunny' : 'nights_stay',
      };
    case 1:
      return {
        description: isDay ? 'Mainly clear' : 'Clear night',
        icon: isDay ? 'wb_sunny' : 'nights_stay',
      };
    case 2:
      return {
        description: 'Partly cloudy',
        icon: isDay ? 'partly_cloudy_day' : 'partly_cloudy_night',
      };
    case 3:
      return {
        description: 'Overcast',
        icon: 'cloud',
      };
    case 45:
      return {
        description: 'Fog',
        icon: 'foggy',
      };
    case 48:
      return {
        description: 'Depositing rime fog',
        icon: 'foggy',
      };
    case 51:
      return {
        description: 'Light drizzle',
        icon: 'rainy',
      };
    case 53:
      return {
        description: 'Moderate drizzle',
        icon: 'rainy',
      };
    case 55:
      return {
        description: 'Dense drizzle',
        icon: 'rainy',
      };
    case 56:
    case 57:
      return {
        description: 'Freezing drizzle',
        icon: 'weather_mix',
      };
    case 61:
      return {
        description: 'Slight rain',
        icon: 'rainy',
      };
    case 63:
      return {
        description: 'Moderate rain',
        icon: 'rainy',
      };
    case 65:
      return {
        description: 'Heavy rain',
        icon: 'rainy',
      };
    case 66:
    case 67:
      return {
        description: 'Freezing rain',
        icon: 'weather_mix',
      };
    case 71:
      return {
        description: 'Slight snow',
        icon: 'ac_unit',
      };
    case 73:
      return {
        description: 'Moderate snow',
        icon: 'ac_unit',
      };
    case 75:
      return {
        description: 'Heavy snow',
        icon: 'ac_unit',
      };
    case 77:
      return {
        description: 'Snow grains',
        icon: 'ac_unit',
      };
    case 80:
      return {
        description: 'Slight rain showers',
        icon: 'rainy',
      };
    case 81:
      return {
        description: 'Moderate rain showers',
        icon: 'rainy',
      };
    case 82:
      return {
        description: 'Violent rain showers',
        icon: 'rainy',
      };
    case 85:
    case 86:
      return {
        description: 'Snow showers',
        icon: 'ac_unit',
      };
    case 95:
      return {
        description: 'Thunderstorm',
        icon: 'thunderstorm',
      };
    case 96:
    case 99:
      return {
        description: 'Thunderstorm with hail',
        icon: 'thunderstorm',
      };
    default:
      return {
        description: 'Overcast',
        icon: 'cloud',
      };
  }
}

/**
 * Temperature formatting helper with unit conversion
 */
export function formatTemp(tempC: number, unit: TempUnit, withUnit = true): string {
  if (tempC === null || tempC === undefined || isNaN(tempC)) {
    return '--';
  }
  const val = unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
  return withUnit ? `${val}°${unit}` : `${val}°`;
}

/**
 * Format ISO time into 12-hour AM/PM format (e.g. "2:00 PM")
 */
function formatHourLabel(isoString: string): string {
  try {
    const parts = isoString.split('T');
    if (parts.length === 2) {
      const timeParts = parts[1].split(':');
      const hour = parseInt(timeParts[0], 10);
      if (!isNaN(hour)) {
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 === 0 ? 12 : hour % 12;
        return `${displayHour} ${ampm}`;
      }
    }
  } catch {
    // fallback
  }
  return isoString;
}

/**
 * Format ISO time into HH:MM AM/PM format (e.g. "6:23 AM")
 */
function formatTimeOnly(isoString: string): string {
  try {
    const parts = isoString.split('T');
    if (parts.length === 2) {
      const timeParts = parts[1].split(':');
      const hour = parseInt(timeParts[0], 10);
      const minute = timeParts[1] ?? '00';
      if (!isNaN(hour)) {
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 === 0 ? 12 : hour % 12;
        return `${displayHour}:${minute} ${ampm}`;
      }
    }
  } catch {
    // fallback
  }
  return isoString;
}

/**
 * Search locations using Open-Meteo Geocoding API
 */
export async function searchCities(query: string, signal?: AbortSignal): Promise<WeatherLocation[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    trimmed
  )}&count=6&language=en&format=json`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Geocoding search failed: HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data.results || !Array.isArray(data.results)) {
    return [];
  }

  return data.results.map((item: any) => {
    const name = item.name;
    const admin1 = item.admin1;
    const country = item.country;

    const parts = [name];
    if (admin1 && admin1 !== name) parts.push(admin1);
    if (country) parts.push(country);

    return {
      name,
      displayName: parts.join(', '),
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone,
      country,
      admin1,
      isCurrentLocation: false,
    };
  });
}

/**
 * Fetch real weather forecast from Open-Meteo
 * Implements 15-minute caching, duplicate request coalescing, and offline fallback
 */
export async function fetchForecast(
  location: WeatherLocation,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<ForecastData> {
  const { latitude, longitude } = location;
  const cacheKey = `${CACHE_PREFIX}${latitude.toFixed(4)}_${longitude.toFixed(4)}`;

  // 1. Check local cache (unless forceRefresh requested)
  if (!options?.forceRefresh) {
    try {
      const cachedRaw = localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        const age = Date.now() - cached.timestamp;
        if (age < CACHE_TTL_MS && cached.data) {
          return {
            ...cached.data,
            location,
            isCached: true,
            isStale: false,
          };
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }

  // 2. Coalesce in-flight requests for identical coordinates
  const flightKey = `${latitude.toFixed(4)}_${longitude.toFixed(4)}`;
  if (inFlightRequests.has(flightKey)) {
    return inFlightRequests.get(flightKey)!;
  }

  // 3. Perform network fetch
  const fetchPromise = (async () => {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto&forecast_days=3`;

      const res = await fetch(url, { signal: options?.signal });
      if (!res.ok) {
        throw new Error(`Open-Meteo API returned HTTP status ${res.status}`);
      }

      const json = await res.json();
      const current = json.current;
      const hourly = json.hourly;
      const daily = json.daily;

      if (!current || !hourly || !hourly.time || !Array.isArray(hourly.time)) {
        throw new Error('Incomplete weather payload received from Open-Meteo.');
      }

      // Determine current local forecast hour index in hourly array
      const currentTimeISO = current.time; // e.g. "2026-11-26T11:45"
      const currentHourPrefix = currentTimeISO.slice(0, 13); // e.g. "2026-11-26T11"

      let startIdx = hourly.time.findIndex((t: string) => t.startsWith(currentHourPrefix));
      if (startIdx === -1) {
        // Fallback: find first hourly timestamp >= current time or default to 0
        startIdx = hourly.time.findIndex((t: string) => t >= currentTimeISO);
        if (startIdx === -1) startIdx = 0;
      }

      // Extract upcoming 24 consecutive hours
      const upcomingTimes = hourly.time.slice(startIdx, startIdx + 24);
      const upcomingTemps = hourly.temperature_2m.slice(startIdx, startIdx + 24);
      const upcomingPops = hourly.precipitation_probability.slice(startIdx, startIdx + 24);
      const upcomingPrecip = hourly.precipitation.slice(startIdx, startIdx + 24);
      const upcomingCodes = hourly.weather_code.slice(startIdx, startIdx + 24);
      const upcomingIsDay = hourly.is_day.slice(startIdx, startIdx + 24);

      // Current calendar day for date transition detection
      const todayDateISO = currentTimeISO.split('T')[0];

      const hourlyItems: HourlyForecastItem[] = upcomingTimes.map((timeISO: string, i: number) => {
        const itemDateISO = timeISO.split('T')[0];
        const isTomorrow = itemDateISO > todayDateISO;
        const weatherCode = upcomingCodes[i] ?? 0;
        const isDayBool = upcomingIsDay[i] === 1;
        const wmo = getWmoWeatherInfo(weatherCode, isDayBool);

        // Missing precipitation probabilities MUST be null (unavailable), never assumed zero
        const rawPop = upcomingPops[i];
        const pop: number | null =
          rawPop === null || rawPop === undefined || isNaN(rawPop)
            ? null
            : Math.min(100, Math.max(0, Math.round(rawPop)));

        const rawPrecip = upcomingPrecip[i];
        const precipitationMm: number | null =
          rawPrecip === null || rawPrecip === undefined || isNaN(rawPrecip) ? null : rawPrecip;

        const tempC = upcomingTemps[i] ?? 0;

        return {
          timeISO,
          label: formatHourLabel(timeISO),
          isNight: !isDayBool,
          pop,
          precipitationMm,
          cond: wmo.description,
          icon: wmo.icon,
          tempC,
          weatherCode,
          isTomorrow,
          dayLabel: isTomorrow ? 'Tomorrow' : 'Today',
        };
      });

      // Current conditions
      const currentIsDay = current.is_day === 1;
      const currentWeatherCode = current.weather_code ?? 0;
      const currentWmo = getWmoWeatherInfo(currentWeatherCode, currentIsDay);
      const currentRainChance = hourlyItems[0]?.pop ?? null;
      const currentPrecipitationMm =
        current.precipitation !== null && current.precipitation !== undefined && !isNaN(current.precipitation)
          ? current.precipitation
          : null;

      // Min/Max temperatures from daily or fallback to 24h slice
      const minTempC = daily?.temperature_2m_min?.[0] ?? Math.min(...upcomingTemps);
      const maxTempC = daily?.temperature_2m_max?.[0] ?? Math.max(...upcomingTemps);

      // Sunrise & Sunset times
      const sunriseTime = daily?.sunrise?.[0] ? formatTimeOnly(daily.sunrise[0]) : '6:00 AM';
      const sunsetTime = daily?.sunset?.[0] ? formatTimeOnly(daily.sunset[0]) : '6:00 PM';

      // Find first upcoming hour with high rain probability (>= 50%)
      const rainHour = hourlyItems.find((h) => h.pop !== null && h.pop >= 50);
      let nextRainText = 'None expected (24h)';
      if (rainHour) {
        nextRainText = rainHour.isTomorrow
          ? `Tomorrow at ${rainHour.label}`
          : `Expected at ${rainHour.label}`;
      } else {
        const moderateRainHour = hourlyItems.find((h) => h.pop !== null && h.pop >= 20);
        if (moderateRainHour) {
          nextRainText = moderateRainHour.isTomorrow
            ? `Chance tomorrow (${moderateRainHour.label})`
            : `Chance at ${moderateRainHour.label} (${moderateRainHour.pop}%)`;
        }
      }

      const now = new Date();
      const updatedAtTime = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const updatedAtLabel = `Updated at ${updatedAtTime}`;

      const forecastData: ForecastData = {
        location,
        updatedAtTime,
        updatedAtLabel,
        isCached: false,
        isStale: false,
        currentTempC: current.temperature_2m ?? 0,
        currentCondition: currentWmo.description,
        currentIcon: currentWmo.icon,
        currentIsDay,
        currentWeatherCode,
        currentRainChance,
        currentPrecipitationMm,
        minTempC,
        maxTempC,
        sunriseTime,
        sunsetTime,
        nextRainText,
        recommendedWindow: null, // Will be attached by dryingAdvisorService
        hourly: hourlyItems,
      };

      // Save to localStorage cache
      try {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            timestamp: Date.now(),
            data: forecastData,
          })
        );
      } catch {
        // Ignore cache storage errors
      }

      return forecastData;
    } catch (err) {
      // Offline fallback: check if we have any stale cached data
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached.data) {
            return {
              ...cached.data,
              location,
              isCached: true,
              isStale: true,
              updatedAtLabel: `${cached.data.updatedAtLabel} (Offline / Cached)`,
            };
          }
        }
      } catch {
        // Ignore cache errors
      }

      throw err;
    } finally {
      inFlightRequests.delete(flightKey);
    }
  })();

  inFlightRequests.set(flightKey, fetchPromise);
  return fetchPromise;
}
