/** Shared scoring helpers. All scoring functions are pure and deterministic. */

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** Discount a score in proportion to the inputs actually available. */
export function accountForMissing(score: number, inputs: Array<number | null>): number {
  const available = inputs.filter((value) => value != null && Number.isFinite(value)).length;
  return Math.round(score * (available / inputs.length));
}

/**
 * Piecewise-linear interpolation over sorted [x, y] points.
 * Values beyond the ends are clamped to the end y's.
 */
export function interp(x: number, points: ReadonlyArray<readonly [number, number]>): number {
  if (x <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return last[1];
}

export function ratingOf(score: number | null) {
  if (score == null) return 'NOT_APPLICABLE' as const;
  if (score >= 70) return 'EXCELLENT' as const;
  if (score >= 40) return 'GOOD' as const;
  if (score >= 20) return 'FAIR' as const;
  return 'POOR' as const;
}

/** Round to 1 decimal for display in metrics/reasons. */
export const r1 = (n: number): number => Math.round(n * 10) / 10;

export const r1OrNull = (n: number | null): number | null => n == null ? null : r1(n);

/* WMO weather-code predicates (https://open-meteo.com/en/docs) */

export const isThunder = (c: number): boolean => c >= 95;
export const isFreezingRain = (c: number): boolean =>
  c === 56 || c === 57 || c === 66 || c === 67;
export const isRain = (c: number): boolean =>
  (c >= 51 && c <= 67) || (c >= 80 && c <= 82);
export const isFog = (c: number): boolean => c === 45 || c === 48;
export const isSnowCode = (c: number): boolean =>
  (c >= 71 && c <= 77) || c === 85 || c === 86;
export const isOvercast = (c: number): boolean => c === 3;
