/**
 * Central configuration, loaded from environment variables with sensible defaults.
 *
 * Cache TTLs (the "refresh" part of the problem):
 *  - geocoding: 30 days (place data barely changes)
 *  - forecast:  3 hours  (Open-Meteo weather models update hourly to 6-hourly)
 *  - marine:    12 hours (marine wave products update every 12-24 hours)
 *
 * FORCE_REFRESH is an internal debug flag (never exposed in the GraphQL API)
 * that bypasses all caches on the next request.
 */

export interface AppConfig {
  port: number;
  dbPath: string;
  geocodingBaseUrl: string;
  forecastBaseUrl: string;
  marineBaseUrl: string;
  geocodeTtlMs: number;
  forecastTtlMs: number;
  marineTtlMs: number;
  maxAttempts: number; // total attempts per upstream call before giving up
  timeoutMs: number;   // per-attempt HTTP timeout
  backoffMs: number;   // base backoff between retries (multiplied by attempt)
  forceRefresh: boolean;
}

const num = (v: string | undefined, d: number): number =>
  v == null || v === '' ? d : Number(v);

const bool = (v: string | undefined, d = false): boolean =>
  v == null || v === '' ? d : v === '1' || v.toLowerCase() === 'true';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: num(env.PORT, 4000),
    dbPath: env.DB_PATH ?? './data/weather.db',
    geocodingBaseUrl: env.GEOCODING_BASE_URL ?? 'https://geocoding-api.open-meteo.com/v1',
    forecastBaseUrl: env.FORECAST_BASE_URL ?? 'https://api.open-meteo.com/v1',
    marineBaseUrl: env.MARINE_BASE_URL ?? 'https://marine-api.open-meteo.com/v1',
    geocodeTtlMs: num(env.GEOCODE_TTL_DAYS, 30) * 24 * 60 * 60 * 1000,
    forecastTtlMs: num(env.FORECAST_TTL_HOURS, 3) * 60 * 60 * 1000,
    marineTtlMs: num(env.MARINE_TTL_HOURS, 12) * 60 * 60 * 1000,
    maxAttempts: num(env.MAX_ATTEMPTS, 3),
    timeoutMs: num(env.HTTP_TIMEOUT_MS, 10_000),
    backoffMs: num(env.HTTP_BACKOFF_MS, 400),
    forceRefresh: bool(env.FORCE_REFRESH, false),
  };
}
