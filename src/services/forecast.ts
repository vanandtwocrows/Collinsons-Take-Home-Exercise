import { insertSnapshot, latestSnapshot } from '../db/repositories/snapshotsRepo';
import { mapForecastDaily, type MappedForecast } from '../domain/mapping';
import type { ServiceDeps } from './deps';

const DAILY_VARS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'apparent_temperature_max',
  'apparent_temperature_min',
  'precipitation_sum',
  'rain_sum',
  'snowfall_sum',
  'precipitation_hours',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
  'sunshine_duration',
  'uv_index_max',
].join(',');

/**
 * Daily weather forecast for a location, cached per-location in SQLite
 * (default TTL: 3 hours — Open-Meteo's weather models update hourly to
 * 6-hourly). On a fetch failure we throw; we never serve stale data.
 */
export function createForecastService(deps: ServiceDeps) {
  return async function getForecast(
    locationId: number,
    latitude: number,
    longitude: number,
  ): Promise<MappedForecast> {
    const cached = latestSnapshot(deps.db, locationId, 'forecast');
    const nowIso = new Date().toISOString();

    if (!deps.config.forceRefresh && cached && cached.status === 'ok' &&
        cached.requested_lat === latitude && cached.requested_lon === longitude &&
        cached.expires_at > nowIso) {
      return mapForecastDaily(JSON.parse(cached.payload_json));
    }

    const url =
      `${deps.config.forecastBaseUrl}/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&daily=${DAILY_VARS}&forecast_days=7&timezone=auto`;

    try {
      const payload: any = await deps.fetchJson(url);
      const expiresAt = new Date(Date.now() + deps.config.forecastTtlMs).toISOString();
      insertSnapshot(deps.db, {
        location_id: locationId,
        source: 'forecast',
        requested_lat: latitude,
        requested_lon: longitude,
        resolved_lat: typeof payload?.latitude === 'number' ? payload.latitude : null,
        resolved_lon: typeof payload?.longitude === 'number' ? payload.longitude : null,
        timezone: typeof payload?.timezone === 'string' ? payload.timezone : null,
        forecast_days: 7,
        payload_json: JSON.stringify(payload),
        status: 'ok',
        error_message: null,
        fetched_at: nowIso,
        expires_at: expiresAt,
      });
      return mapForecastDaily(payload);
    } catch (err) {
      insertSnapshot(deps.db, {
        location_id: locationId,
        source: 'forecast',
        requested_lat: latitude,
        requested_lon: longitude,
        resolved_lat: null,
        resolved_lon: null,
        timezone: null,
        forecast_days: 7,
        payload_json: '',
        status: 'error',
        error_message: err instanceof Error ? err.message : String(err),
        fetched_at: nowIso,
        expires_at: nowIso,
      });
      throw err;
    }
  };
}
