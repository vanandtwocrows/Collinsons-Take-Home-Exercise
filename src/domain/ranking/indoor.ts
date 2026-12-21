import type { ActivityScore, ForecastDayMetrics } from './types';
import { accountForMissing, r1OrNull } from './util';
import { clamp, interp, isFog, isRain, isSnowCode, isThunder, r1, ratingOf } from './util';

/**
 * Indoor sightseeing — a RECOMMENDATION, not a suitability measure.
 *
 * Indoor sightseeing is possible on any day, so a literal suitability score would
 * be near-constant. Instead the score rises when outdoor conditions are poor
 * (assumption flagged for the PM — see docs/questions-and-assumptions.md):
 *
 *  - Precip            40 pts: rain/snow make the outdoors unpleasant.
 *  - Thermal discomfort 25 pts: far outside the comfortable 15-25°C band.
 *  - Wind              15 pts: strong gusts.
 *  - Gloom             20 pts: low sunshine, fog, storms (snowy days nudge it too).
 *
 * Floor of 20: a beautiful day is "less compelling" for indoors, not bad.
 * Score = 20 + 0.8 * raw, so raw 0 -> 20 and raw 100 -> 100.
 */
export function scoreIndoor(d: ForecastDayMetrics): ActivityScore {
  const precip = d.precipSum ?? 0;
  const apparent = d.apparentMax ?? d.tempMax ?? 20;
  const gusts = Math.max(d.gustsMax ?? 0, d.windMax ?? 0);
  const sunshine = d.sunshineHours ?? 14;
  const code = d.weatherCode ?? 0;

  const precipPts = clamp(
    interp(precip, [[0, 0], [1, 8], [2, 14], [5, 24], [10, 36], [20, 40]]),
    0,
    40,
  );
  const thermalPts = clamp(
    interp(apparent, [
      [-10, 25], [0, 20], [5, 12], [15, 0], [25, 0], [30, 10], [35, 20], [42, 25],
    ]),
    0,
    25,
  );
  const windPts = clamp(interp(gusts, [[0, 0], [30, 4], [50, 10], [70, 15]]), 0, 15);

  let gloomPts = clamp(interp(sunshine, [[0, 20], [10, 2], [14, 0]]), 0, 20);
  if (isThunder(code)) gloomPts += 6;
  else if (isFog(code)) gloomPts += 5;
  else if (isRain(code)) gloomPts += 4;
  else if (isSnowCode(code)) gloomPts += 3;
  gloomPts = clamp(gloomPts, 0, 20);

  const raw = clamp(precipPts + thermalPts + windPts + gloomPts, 0, 100);
  const score = accountForMissing(Math.round(20 + 0.8 * raw), [
    d.precipSum, d.apparentMax ?? d.tempMax, d.gustsMax ?? d.windMax,
    d.sunshineHours, d.weatherCode,
  ]);

  const reason =
    raw >= 50
      ? `Poor outdoor weather (precip ${d.precipSum == null ? 'unknown' : r1(precip) + ' mm'}, apparent ${d.apparentMax == null && d.tempMax == null ? 'unknown' : r1(apparent) + '°C'}) — good day to be indoors`
      : 'Outdoor weather looks reasonable — indoor sightseeing less compelling';

  return {
    activity: 'INDOOR_SIGHTSEEING',
    score,
    rating: ratingOf(score),
    applicable: true,
    reason,
    metrics: {
      precipitation_mm: r1OrNull(d.precipSum),
      apparent_max_c: r1OrNull(d.apparentMax ?? d.tempMax),
      wind_gusts_kmh: r1OrNull(d.gustsMax ?? d.windMax),
      sunshine_hours: r1OrNull(d.sunshineHours),
      weather_code: d.weatherCode,
    },
  };
}
