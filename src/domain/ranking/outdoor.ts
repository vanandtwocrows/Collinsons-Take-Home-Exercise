import type { ActivityScore, ForecastDayMetrics } from './types';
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
  const precip = d.precipSum ?? 0;
  const prob = d.precipProbMax ?? 0;
  const hours = d.precipHours ?? 0;
  const apparent = d.apparentMax ?? d.tempMax ?? 20;
  const wind = d.windMax ?? 0;
  const gusts = d.gustsMax ?? 0;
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

  const parts: string[] = [
    `precip ${r1(precip)} mm (${Math.round(prob)}% chance)`,
    `apparent max ${r1(apparent)}°C`,
    `${r1(sunshine)}h sunshine`,
  ];
  if (isThunder(code)) parts.push('thunderstorm');

  return {
    activity: 'OUTDOOR_SIGHTSEEING',
    score,
    rating: ratingOf(score),
    applicable: true,
    reason: parts.join(', '),
    metrics: {
      precipitation_mm: r1(precip),
      precipitation_probability_pct: Math.round(prob),
      precipitation_hours: r1(hours),
      apparent_max_c: r1(apparent),
      wind_max_kmh: r1(wind),
      wind_gusts_kmh: r1(gusts),
      sunshine_hours: r1(sunshine),
      weather_code: code,
    },
  };
}
