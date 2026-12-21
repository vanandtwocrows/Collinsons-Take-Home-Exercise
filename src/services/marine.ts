import { insertSnapshot, latestSnapshot } from '../db/repositories/snapshotsRepo';
import { mapMarineDaily, type MappedMarine } from '../domain/mapping';
import type { ServiceDeps } from './deps';

const DAILY_VARS = [
  'wave_height_max',
  'wave_direction_dominant',
  'wave_period_max',
  'wind_wave_height_max',
  'swell_wave_height_max',
].join(',');

/**
 * Daily marine (wave) forecast, cached separately from the weather forecast
 * (default TTL: 12 hours — marine wave products update every 12-24 hours).
 *
 * Note: for inland locations the API returns HTTP 200 with null wave values —
 * that's a successful, cacheable response that makes surfing N/A, not an error.
 * A real fetch failure throws (no stale fallback).
 */
export function createMarineService(deps: ServiceDeps) {
  return async function getMarine(
    locationId: number,
    latitude: number,
    longitude: number,
  ): Promise<MappedMarine> {
    const cached = latestSnapshot(deps.db, locationId, 'marine');
    const nowIso = new Date().toISOString();

    if (!deps.config.forceRefresh && cached && cached.status === 'ok' &&
        cached.requested_lat === latitude && cached.requested_lon === longitude &&
        cached.expires_at > nowIso) {
      return mapMarineDaily(JSON.parse(cached.payload_json));
    }

    const url =
      `${deps.config.marineBaseUrl}/marine?latitude=${latitude}&longitude=${longitude}` +
      `&daily=${DAILY_VARS}&forecast_days=7&timezone=auto`;

    try {
      const payload: any = await deps.fetchJson(url);
      const expiresAt = new Date(Date.now() + deps.config.marineTtlMs).toISOString();
      insertSnapshot(deps.db, {
        location_id: locationId,
        source: 'marine',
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
      return mapMarineDaily(payload);
    } catch (err) {
      insertSnapshot(deps.db, {
        location_id: locationId,
        source: 'marine',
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
