/**
 * Smart Drying Advisor Service
 * Evaluates real Firebase sensors alongside Open-Meteo forecasts
 * Answers: "Should I hang my clothes outside right now?"
 */

import {
  DryingRecommendation,
  ForecastData,
  HourlyForecastItem,
  RecommendedWindow,
} from '../types/sundry';

/**
 * Configurable precipitation probability risk thresholds
 */
export const RAIN_RISK_THRESHOLDS = {
  LOW: 20, // Below 20%: Low risk / Favourable
  MODERATE: 50, // 20% to below 50%: Moderate risk; 50%+ High risk
};

/**
 * Calculates the best favourable drying window from the upcoming 24 hours
 * Requirements:
 * - A favourable drying window MUST strictly have daylight (!h.isNight)
 *   AND precipitation probability below 20% (h.pop !== null && h.pop < 20).
 * - Never classify high-risk weather as suitable merely because it has the lowest available rain probability.
 * - Missing precipitation probabilities (null) are handled as unavailable, not zero or favourable.
 * - Minimum window duration is 2 consecutive hours.
 * - If no favourable window exists, returns null.
 */
export function calculateBestDryingWindow(hourly: HourlyForecastItem[]): RecommendedWindow | null {
  if (!hourly || hourly.length === 0) return null;

  interface WindowCandidate {
    startIdx: number;
    endIdx: number;
    durationHours: number;
    maxPop: number;
    isTomorrow: boolean;
  }

  const candidates: WindowCandidate[] = [];
  let currentStart = -1;

  for (let i = 0; i < hourly.length; i++) {
    const h = hourly[i];
    const isDay = !h.isNight;
    // Strictly below 20% precipitation probability; missing (null) values are NOT favourable
    const isFavourableRain = h.pop !== null && h.pop < RAIN_RISK_THRESHOLDS.LOW;

    if (isDay && isFavourableRain) {
      if (currentStart === -1) {
        currentStart = i;
      }
    } else {
      if (currentStart !== -1) {
        const duration = i - currentStart;
        if (duration >= 2) {
          // Minimum 2-hour window
          const block = hourly.slice(currentStart, i);
          const maxPop = Math.max(...block.map((item) => (item.pop ?? 0)));
          candidates.push({
            startIdx: currentStart,
            endIdx: i - 1,
            durationHours: duration,
            maxPop,
            isTomorrow: Boolean(hourly[currentStart].isTomorrow),
          });
        }
        currentStart = -1;
      }
    }
  }

  // Check tail window
  if (currentStart !== -1) {
    const duration = hourly.length - currentStart;
    if (duration >= 2) {
      const block = hourly.slice(currentStart, hourly.length);
      const maxPop = Math.max(...block.map((item) => (item.pop ?? 0)));
      candidates.push({
        startIdx: currentStart,
        endIdx: hourly.length - 1,
        durationHours: duration,
        maxPop,
        isTomorrow: Boolean(hourly[currentStart].isTomorrow),
      });
    }
  }

  // If no block meets the strict daylight + <20% rain criterion, DO NOT relax thresholds!
  if (candidates.length === 0) {
    return null;
  }

  // Prioritize a window starting right now (startIdx === 0), otherwise take the earliest available
  const currentWindow = candidates.find((c) => c.startIdx === 0);
  const best = currentWindow ?? candidates[0];

  const startItem = hourly[best.startIdx];
  const endItem = hourly[best.endIdx];
  const startTime = startItem.label;
  const endTime = endItem.label;

  const prefix = best.isTomorrow ? 'Tomorrow ' : '';
  const label = `${prefix}${startTime} – ${endTime}`;

  let durationNote = `${best.durationHours} hrs sunny dry stretch (< 20% rain)`;
  let summaryHeadline = `Good conditions for drying until ${endTime}.`;

  // Check if upcoming rain cuts off this window
  if (
    best.endIdx + 1 < hourly.length &&
    hourly[best.endIdx + 1].pop !== null &&
    (hourly[best.endIdx + 1].pop as number) >= RAIN_RISK_THRESHOLDS.MODERATE
  ) {
    const rainTime = hourly[best.endIdx + 1].label;
    durationNote = `${best.durationHours} hrs before rain at ${rainTime}`;
    summaryHeadline = `Rain is likely this afternoon. Consider bringing clothes inside before ${endTime}.`;
  } else if (best.isTomorrow) {
    durationNote = `${best.durationHours} hrs clear morning window (< 20% rain)`;
    summaryHeadline = 'Tomorrow morning will offer better drying conditions.';
  }

  return {
    startIdx: best.startIdx,
    endIdx: best.endIdx,
    startTime,
    endTime,
    label,
    durationHours: best.durationHours,
    durationNote,
    maxPop: best.maxPop,
    isTomorrow: best.isTomorrow,
    summaryHeadline,
  };
}

/**
 * Evaluates drying conditions across all 7 priority tiers
 * Requirements:
 * - Do NOT issue confident current-condition recommendations using unverified or stale sensor data.
 * - Clearly distinguish last-reported physical sensor readings from verified live readings.
 * - Priority 1: Verified rain detected -> Do Not Hang Clothes
 * - Priority 2: Verified darkness detected -> Wait Until Daylight
 * - Priority 3: Bright, dry, low rain risk (< 20% in next 3h) -> Excellent for Drying
 * - Priority 4: Moderate rain risk (20% to < 50% in next 3h) -> Dry with Caution
 * - Priority 5: High rain risk (>= 50% in next 3h) -> Not Recommended
 * - Priority 6: Forecast unavailable -> Limited Weather Information
 * - Priority 7: Sensor data unavailable, unverified, or disconnected -> Sensor Data Unavailable
 */
export function evaluateDryingAdvice(params: {
  rainDetected: boolean | null;
  isDaylight: boolean | null;
  isLive: boolean;
  forecastData: ForecastData | null;
}): DryingRecommendation {
  const { rainDetected, isDaylight, isLive, forecastData } = params;

  // Attached or calculated recommended window (strictly daylight and < 20% rain)
  const recWindow =
    forecastData?.recommendedWindow ??
    (forecastData?.hourly ? calculateBestDryingWindow(forecastData.hourly) : null);

  // PRIORITY 7: Sensor data unavailable, unverified, or stale
  // NEVER issue confident current-condition recommendations using unverified or stale sensor data!
  if (!isLive || rainDetected === null || isDaylight === null) {
    const windowNote = recWindow
      ? `Upcoming forecast suggests a drying window at ${recWindow.label} (${recWindow.durationNote}), but live patio confirmation is paused.`
      : 'Forecast information is displayed below, but live patio sensor verification is currently paused.';

    return {
      verdict: 'sensor_unavailable',
      cardTone: 'subtle',
      iconBox: 'bg-surface-container text-on-surface-variant',
      icon: 'sensors_off',
      verdictLabel: 'Guidance paused',
      verdictTone: 'neutral',
      stateTitle: 'Sensor Readings Unverified',
      headline: 'Waiting for verified live readings from your patio SunDry unit.',
      explanation: `Current patio conditions cannot be verified in real time. Do not rely on last-reported sensor data for active drying decisions. ${windowNote}`,
      recommendedWindow: recWindow,
    };
  }

  // PRIORITY 1: Verified actual rain detected by physical patio sensor
  // Takes absolute precedence over all forecasts!
  if (rainDetected === true) {
    return {
      verdict: 'do_not_hang',
      cardTone: 'rain',
      iconBox: 'bg-rain text-on-rain',
      icon: 'rainy',
      verdictLabel: 'Do not hang outside',
      verdictTone: 'rain',
      stateTitle: 'Do Not Hang Clothes',
      headline: "It's currently raining outside. Keep your clothes protected.",
      explanation:
        'Active rainfall is detected on your patio by the physical rain sensor. Physical sensor readings always override weather forecasts.',
      recommendedWindow: recWindow,
    };
  }

  // PRIORITY 2: Verified actual darkness detected (dry outside)
  if (isDaylight === false) {
    const windowText = recWindow
      ? `The next favourable drying window (< 20% rain) is ${recWindow.label} (${recWindow.durationNote}).`
      : 'No suitable drying window found in the next 24 hours.';

    return {
      verdict: 'wait_daylight',
      cardTone: 'night',
      iconBox: 'bg-night text-on-night',
      icon: 'nights_stay',
      verdictLabel: 'Wait until daylight',
      verdictTone: 'night',
      stateTitle: 'Wait Until Daylight',
      headline: 'Current light conditions are unsuitable for outdoor drying.',
      explanation: `Patio daylight sensor indicates darkness. Outdoor air drying will resume when natural daylight returns. ${windowText}`,
      recommendedWindow: recWindow,
    };
  }

  // PRIORITY 6: Forecast unavailable (bright and dry on patio, but no weather forecast)
  if (!forecastData || !forecastData.hourly || forecastData.hourly.length === 0) {
    return {
      verdict: 'limited_info',
      cardTone: 'subtle',
      iconBox: 'bg-surface-container text-on-surface-variant',
      icon: 'cloud_off',
      verdictLabel: 'Forecast unavailable',
      verdictTone: 'neutral',
      stateTitle: 'Weather Forecast Unavailable',
      headline: 'Patio sensors report dry daylight, but weather forecast is unavailable.',
      explanation:
        'Physical sensors report bright, dry conditions right now. Upcoming rain risk and drying windows cannot be verified without forecast data. Monitor patio sensors directly.',
      recommendedWindow: null,
    };
  }

  // Evaluate precipitation probabilities over the NEXT 3 HOURS
  const next3Hours = forecastData.hourly.slice(0, 3);
  const knownPops = next3Hours
    .map((h) => h.pop)
    .filter((p): p is number => p !== null);

  // If precipitation probabilities are missing for upcoming hours, handle as unavailable
  if (knownPops.length === 0) {
    return {
      verdict: 'limited_info',
      cardTone: 'subtle',
      iconBox: 'bg-surface-container text-on-surface-variant',
      icon: 'help_outline',
      verdictLabel: 'Rain chance unavailable',
      verdictTone: 'neutral',
      stateTitle: 'Rain Probability Unavailable',
      headline: 'Precipitation probabilities are currently unavailable from the forecast.',
      explanation:
        'Live patio sensors confirm bright and dry conditions, but upcoming precipitation probabilities could not be retrieved. Monitor patio sensors directly.',
      recommendedWindow: recWindow,
    };
  }

  const maxRainChanceInNext3Hours = Math.max(...knownPops);

  // PRIORITY 5: High forecast rain risk (>= 50%)
  if (maxRainChanceInNext3Hours >= RAIN_RISK_THRESHOLDS.MODERATE) {
    return {
      verdict: 'not_recommended',
      cardTone: 'rain',
      iconBox: 'bg-rain text-on-rain',
      icon: 'umbrella',
      verdictLabel: 'Avoid hanging outside',
      verdictTone: 'rain',
      stateTitle: 'Not Recommended',
      headline: 'Rain is likely soon. Consider waiting for better drying conditions.',
      explanation: `Upcoming forecast indicates up to ${maxRainChanceInNext3Hours}% rain probability in the next 3 hours. Although patio sensors are dry now, rain is approaching.`,
      recommendedWindow: recWindow,
    };
  }

  // PRIORITY 4: Moderate forecast rain risk (20% to < 50%)
  if (maxRainChanceInNext3Hours >= RAIN_RISK_THRESHOLDS.LOW) {
    return {
      verdict: 'caution',
      cardTone: 'warning',
      iconBox: 'bg-warning text-on-warning',
      icon: 'schedule',
      verdictLabel: 'Dry with caution',
      verdictTone: 'warning',
      stateTitle: 'Dry with Caution',
      headline: 'Rain is possible in the next few hours. Monitor the weather while drying your clothes.',
      explanation: `Forecast shows a ${maxRainChanceInNext3Hours}% chance of precipitation in the next 3 hours. Suitable for a short drying stretch, but keep an eye on conditions.`,
      recommendedWindow: recWindow,
    };
  }

  // PRIORITY 3: Bright and dry with low forecast rain risk (< 20%)
  return {
    verdict: 'excellent',
    cardTone: 'primary',
    iconBox: 'bg-primary text-on-primary',
    icon: 'wb_sunny',
    verdictLabel: 'Great time to hang',
    verdictTone: 'success',
    stateTitle: 'Excellent for Drying',
    headline: "It's a good time to hang your clothes outdoors.",
    explanation:
      'Live patio sensors report bright, dry conditions paired with favourable daylight and low precipitation risk (< 20%).',
    recommendedWindow: recWindow,
  };
}
