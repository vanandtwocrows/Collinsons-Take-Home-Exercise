import type { ActivityScore, ForecastDayMetrics } from './types';
import {
  clamp,
  interp,
  isFog,
  isFreezingRain,
  isRain,
  isThunder,
  r1,
  ratingOf,
} from './util';

/**
 * Skiing — weather suitability, NOT resort/lift status (weather-only assumption).
 *
 * Components (0-100):
 *  - Snow     40 pts: fresh snowfall. 1-15cm is ideal; heavy dumps (>15cm) taper.
 *  - Temp     25 pts: ideal daily max -10..-2°C (keeps snow quality); >3°C melts,
 *                     extreme cold is harsh.
 *  - Wind     20 pts: <20 km/h good, 20-40 fair, >45 poor (comfort + lift closures).
 *  - Conditions 15 pts: sunshine helps, rain/freezing rain/thunder hurt.
 *
 * Cap: with no fresh snow we never score above 19/100 (POOR band) — the daily-only
 * model can't see base depth, so "no fresh snow" can never be a *good* ski day
 * in a weather-only ranking.
 */
export function scoreSkiing(d: ForecastDayMetrics): ActivityScore {
  const snowCm = d.snowfallSum ?? 0;
  const tempMax = d.tempMax ?? d.tempMin ?? 20;
  const wind = d.windMax ?? 0;
  const gusts = d.gustsMax ?? 0;
  const sunshine = d.sunshineHours ?? 0;
  const code = d.weatherCode ?? 0;

  const snowPts = interp(snowCm, [
    [0, 0], [0.5, 12], [1, 28], [5, 40], [15, 40], [40, 24], [80, 10],
  ]);
  const tempPts = interp(tempMax, [
    [-30, 8], [-25, 14], [-20, 20], [-10, 25], [-2, 25], [0, 22], [3, 14], [5, 6], [8, 0],
  ]);
  const gustPenalty = gusts > 60 ? Math.min(5, (gusts - 60) / 8) : 0;
  const windPts = clamp(
    interp(wind, [[0, 20], [20, 20], [40, 10], [45, 7], [60, 0]]) - gustPenalty,
    0,
    20,
  );

  let condPts = 8 + interp(sunshine, [[0, 0], [4, 3], [10, 7]]);
  if (isThunder(code)) condPts -= 8;
  else if (isFreezingRain(code)) condPts -= 8;
  else if (isRain(code)) condPts -= 6;
  if (isFog(code)) condPts -= 3;
  condPts = clamp(condPts, 0, 15);

  let score = clamp(snowPts + tempPts + windPts + condPts, 0, 100);
  if (snowCm === 0) score = Math.min(score, 19);
  score = Math.round(score);

  const parts: string[] = [
    snowCm > 0 ? `fresh snow ${r1(snowCm)} cm` : 'no fresh snow',
    `max ${r1(tempMax)}°C`,
    `wind ${r1(wind)} km/h`,
  ];
  if (isRain(code) && !isFreezingRain(code) && !isThunder(code)) parts.push('rain expected');
  if (isThunder(code)) parts.push('thunderstorm');

  return {
    activity: 'SKIING',
    score,
    rating: ratingOf(score),
    applicable: true,
    reason: parts.join(', '),
    metrics: {
      snowfall_cm: r1(snowCm),
      temperature_max_c: r1(tempMax),
      wind_max_kmh: r1(wind),
      wind_gusts_kmh: r1(gusts),
      sunshine_hours: r1(sunshine),
      weather_code: code,
    },
  };
}
