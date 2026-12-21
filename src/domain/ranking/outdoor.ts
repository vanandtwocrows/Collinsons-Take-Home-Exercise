import type { ActivityScore, ForecastDayMetrics } from './types';
import { accountForMissing, r1OrNull } from './util';
import {
  clamp,
  interp,
  isFog,
  isOvercast,
  isRain,
  isThunder,
  r1,
  ratingOf,
} from './util';

/**
 * Outdoor sightseeing.
 *
 * Components (0-100):
 *  - Precip        35 pts: 0 mm best, penalised by amount + probability + hours.
 *  - Thermal comfort 30 pts: ideal apparent max 15-25°C; very cold / very hot penalised.
 *  - Wind          15 pts: comfort factor.
 *  - Sky           20 pts: sunshine helps; fog/thunder/rain/overcast penalised.
 *
 * Caps: thunderstorms cap the day at POOR (safety); >10 mm rain caps at 25.
 */
export function scoreOutdoor(d: ForecastDayMetrics): ActivityScore {
  const precip = d.precipSum ?? 20;
  const prob = d.precipProbMax ?? 100;
  const hours = d.precipHours ?? 10;
  const apparent = d.apparentMax ?? d.tempMax ?? -10;
  const wind = d.windMax ?? 50;
  const gusts = d.gustsMax ?? 100;
  const sunshine = d.sunshineHours ?? 0;
  const code = d.weatherCode ?? 0;

  const precipPts = clamp(
    interp(precip, [[0, 35], [0.5, 33], [1, 28], [2, 22], [5, 10], [10, 4], [20, 2]]) -
      (prob / 100) * 5 -
      Math.min(5, hours * 0.5),
    0,
    35,
  );
  const thermalPts = clamp(
    interp(apparent, [
      [-10, 0], [0, 8], [5, 16], [8, 22], [15, 30], [25, 30], [30, 22], [32, 16], [38, 4], [45, 0],
    ]),
    0,
    30,
  );
  const gustPenalty = gusts > 60 ? Math.min(4, (gusts - 60) / 10) : 0;
  const windPts = clamp(interp(wind, [[0, 15], [20, 15], [35, 8], [50, 0]]) - gustPenalty, 0, 15);

  let skyPts = interp(sunshine, [[0, 4], [2, 8], [4, 12], [8, 18], [12, 20]]);
  if (isThunder(code)) skyPts -= 10;
  else if (isFog(code)) skyPts -= 6;
  else if (isRain(code)) skyPts -= 4;
  else if (isOvercast(code)) skyPts -= 2;
  skyPts = clamp(skyPts, 0, 20);

  let score = Math.round(clamp(precipPts + thermalPts + windPts + skyPts, 0, 100));
  if (isThunder(code)) score = Math.min(score, 19);
  if (precip > 10) score = Math.min(score, 25);
  score = accountForMissing(score, [
    d.precipSum, d.precipProbMax, d.precipHours, d.apparentMax ?? d.tempMax,
    d.windMax, d.gustsMax, d.sunshineHours, d.weatherCode,
  ]);

  const parts: string[] = [
    `precip ${d.precipSum == null ? 'unknown' : r1(precip) + ' mm'}`,
    `apparent max ${d.apparentMax == null && d.tempMax == null ? 'unknown' : r1(apparent) + '°C'}`,
    `sunshine ${d.sunshineHours == null ? 'unknown' : r1(sunshine) + 'h'}`,
  ];
  if (isThunder(code)) parts.push('thunderstorm');

  return {
    activity: 'OUTDOOR_SIGHTSEEING',
    score,
    rating: ratingOf(score),
    applicable: true,
    reason: parts.join(', '),
    metrics: {
      precipitation_mm: r1OrNull(d.precipSum),
      precipitation_probability_pct: d.precipProbMax == null ? null : Math.round(d.precipProbMax),
      precipitation_hours: r1OrNull(d.precipHours),
      apparent_max_c: r1OrNull(d.apparentMax ?? d.tempMax),
      wind_max_kmh: r1OrNull(d.windMax),
      wind_gusts_kmh: r1OrNull(d.gustsMax),
      sunshine_hours: r1OrNull(d.sunshineHours),
      weather_code: d.weatherCode,
    },
  };
}
