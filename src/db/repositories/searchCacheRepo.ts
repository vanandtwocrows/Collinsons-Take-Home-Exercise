import type Database from 'better-sqlite3';

/** A single result row from Open-Meteo's geocoding API. */
export interface GeoApiResult {
  id?: number;
  name: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  country?: string;
  country_code?: string;
  timezone?: string;
  feature_code?: string;
  population?: number;
}

export interface LocationRow {
  id: number;
  provider_location_id: number | null;
  query_normalized: string;
  name: string;
  country: string | null;
  country_code: string | null;
  latitude: number;
  longitude: number;
  timezone: string | null;
  elevation: number | null;
  feature_code: string | null;
  population: number | null;
  raw_json: string;
  fetched_at: string;
  expires_at: string;
}

export interface SearchCacheRow {
  id: number;
  query_normalized: string;
  results_json: string;
  selected_location_id: number;
  fetched_at: string;
  expires_at: string;
}

/**
 * Insert or find a row in `locations` for a geocoding result.
 * Dedups by provider id when present, otherwise by name + coordinates.
 * Refreshes the stored details when an existing location is found.
 */
export function upsertLocation(
  db: Database.Database,
  geo: GeoApiResult,
  queryNormalized: string,
  fetchedAtIso: string,
  expiresAtIso: string,
): number {
  const byProvider =
    geo.id != null
      ? (db
          .prepare('SELECT id FROM locations WHERE provider_location_id = ?')
          .get(geo.id) as { id: number } | undefined)
      : undefined;
  const refresh = (id: number): number => {
    db.prepare(`
      UPDATE locations SET
        provider_location_id = ?, query_normalized = ?, name = ?, country = ?,
        country_code = ?, latitude = ?, longitude = ?, timezone = ?,
        elevation = ?, feature_code = ?, population = ?, raw_json = ?,
        fetched_at = ?, expires_at = ?
      WHERE id = ?
    `).run(
      geo.id ?? null, queryNormalized, geo.name, geo.country ?? null,
      geo.country_code ?? null, geo.latitude, geo.longitude, geo.timezone ?? null,
      geo.elevation ?? null, geo.feature_code ?? null, geo.population ?? null,
      JSON.stringify(geo), fetchedAtIso, expiresAtIso, id,
    );
    return id;
  };
  if (byProvider) return refresh(byProvider.id);

  const byCoords = db
    .prepare(
      `SELECT id FROM locations
       WHERE name = ? AND ABS(latitude - ?) < 0.0001 AND ABS(longitude - ?) < 0.0001`,
    )
    .get(geo.name, geo.latitude, geo.longitude) as { id: number } | undefined;
  if (byCoords) return refresh(byCoords.id);

  const info = db
    .prepare(
      `INSERT INTO locations
        (provider_location_id, query_normalized, name, country, country_code,
         latitude, longitude, timezone, elevation, feature_code, population,
         raw_json, fetched_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      geo.id ?? null,
      queryNormalized,
      geo.name,
      geo.country ?? null,
      geo.country_code ?? null,
      geo.latitude,
      geo.longitude,
      geo.timezone ?? null,
      geo.elevation ?? null,
      geo.feature_code ?? null,
      geo.population ?? null,
      JSON.stringify(geo),
      fetchedAtIso,
      expiresAtIso,
    );
  return Number(info.lastInsertRowid);
}

export function getLocationById(db: Database.Database, id: number): LocationRow | undefined {
  return db.prepare('SELECT * FROM locations WHERE id = ?').get(id) as LocationRow | undefined;
}

export function getSearchCache(
  db: Database.Database,
  queryNormalized: string,
): SearchCacheRow | undefined {
  return db
    .prepare('SELECT * FROM location_search_cache WHERE query_normalized = ?')
    .get(queryNormalized) as SearchCacheRow | undefined;
}

/** One record per search: the full result list + the selected location. */
export function saveSearchCache(
  db: Database.Database,
  queryNormalized: string,
  resultsJson: string,
  selectedLocationId: number,
  fetchedAtIso: string,
  expiresAtIso: string,
): void {
  db.prepare(
    `INSERT INTO location_search_cache
        (query_normalized, results_json, selected_location_id, fetched_at, expires_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(query_normalized) DO UPDATE SET
        results_json = excluded.results_json,
        selected_location_id = excluded.selected_location_id,
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at`,
  ).run(queryNormalized, resultsJson, selectedLocationId, fetchedAtIso, expiresAtIso);
}
