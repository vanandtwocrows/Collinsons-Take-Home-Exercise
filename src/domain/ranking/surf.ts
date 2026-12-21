import type { ActivityScore, ForecastDayMetrics, MarineDayMetrics } from './types';
import { clamp, interp, isThunder, r1, ratingOf } from './util';

/**
 * Surfing — general recreational assumption (see docs/questions-and-assumptions.md).
 *
 * Gate: Open-Meteo's marine API returns null wave data for inland locations
 * (verified: Vienna, Johannesburg, Innsbruck, Munich, Zurich, Denver). We treat
 * "no wave data" as "surfing not applicable here" rather than "calm seas".
 *
 * Components (0-100, when applicable):
 *  - Wave height 45 pts: ideal 0.8-2.0 m for recreational surfing.
 *  - Period      25 pts: >= 8s = clean groundswell; < 5s = choppy.
 *  - Wind        15 pts: lighter wind = cleaner faces (onshore/offshore can't be
 *                        known without coastline orientation — documented limitation).
 *  - Comfort     15 pts: air temperature + storms.
 *
 * Caps: flat (<0.4 m) can never score above POOR; waves >3 m are expert territory
 * and never score GOOD for a recreational ranking.
 */
export function scoreSurfing(
  d: ForecastDayMetrics,
  m: MarineDayMetrics | null,
): ActivityScore {
  const waveHeight = m?.waveHeightMax ?? null;

  if (waveHeight == null) {
    return {
      activity: 'SURFING',
      score: null,
      rating: 'NOT_APPLICABLE',
      applicable: false,
      reason: 'No marine forecast data for this location (likely inland) — surfing not applicable',
      metrics: null,
    };
  }

  const period = m?.wavePeriodMax ?? null;
  const wind = d.windMax ?? 0;
  const apparent = d.apparentMax ?? d.tempMax ?? 20;
  const code = d.weatherCode ?? 0;

  const wavePts = interp(waveHeight, [
    [0, 0], [0.3, 8], [0.5, 30], [0.8, 45], [2, 45], [2.5, 38], [3, 28], [3.5, 16], [5, 8], [8, 3],
  ]);
  const periodPts =
    period == null
      ? 8
      : clamp(interp(period, [[0, 0], [5, 5], [6, 12], [8, 25], [14, 25], [20, 20]]), 0, 25);
  const windPts = clamp(interp(wind, [[0, 15], [20, 15], [35, 8], [50, 0]]), 0, 15);
  const comfortPts = clamp(
    interp(apparent, [[-5, 0], [5, 7], [12, 12], [25, 15], [32, 12], [40, 5]]) -
      (isThunder(code) ? 5 : 0),
    0,
    15,
  );

  let score = clamp(wavePts + periodPts + windPts + comfortPts, 0, 100);
  if (waveHeight < 0.4) score = Math.min(score, 19);
  if (waveHeight > 3.0) score = Math.min(score, 39);
  score = Math.round(score);

  const periodText = period != null ? ` at ${r1(period)} s` : '';
  return {
    activity: 'SURFING',
    score,
    rating: ratingOf(score),
    applicable: true,
    reason: `waves ${r1(waveHeight)} m${periodText}, wind ${r1(wind)} km/h, apparent ${r1(apparent)}°C`,
    metrics: {
      wave_height_m: r1(waveHeight),
      wave_period_s: period != null ? r1(period) : null,
      wave_direction_deg: m?.waveDirectionDominant ?? null,
      wind_max_kmh: r1(wind),
      apparent_max_c: r1(apparent),
      weather_code: code,
    },
  };
}
