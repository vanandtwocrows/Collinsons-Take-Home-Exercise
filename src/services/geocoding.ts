import type Database from 'better-sqlite3';
import {
  getSearchCache,
  getLocationById,
  saveSearchCache,
  upsertLocation,
  type GeoApiResult,
  type LocationRow,
} from '../db/repositories/searchCacheRepo';
import { invalidPlace, locationNotFound } from '../utils/errors';
import type { ServiceDeps } from './deps';

/** Shape returned by the API + stored in cache, shaped for the GraphQL layer. */
export interface LocationInfo {
  id: number | null;
  name: string;
  country: string | null;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  timezone: string | null;
  elevation: number | null;
  featureCode: string | null;
  population: number | null;
}

export interface ResolvedPlace {
  query: string;
  locationDbId: number;
  selected: LocationInfo;
  /** Other matches, so the caller can retry with something more specific. */
  alternatives: LocationInfo[];
  fromCache: boolean;
}

export function normalizeQuery(place: string): string {
  return place.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Location selection heuristic (hard-coded for the lean v1 endpoint):
 *  1. Feature class: capital (PPLC) > admin centre (PPLA*) > country (PCLI)
 *     > town (PPL) > everything else (airports, capes, parks...).
 *     Countries outrank same-named small towns so a broad search like
 *     "Austria" resolves to the country, not a village in Mexico.
 *  2. Higher population.
 *  3. API order.
 */
const FEATURE_PRIORITY: Record<string, number> = {
  PPLC: 5,
  PPLA: 4,
  PPLA2: 3,
  PPLA3: 3,
  PPLA4: 3,
  PCLI: 2.6,
  PPL: 2.5,
  PPLX: 2,
  ADM1: 1.5,
};

const featurePriority = (r: GeoApiResult): number =>
  r.feature_code ? FEATURE_PRIORITY[r.feature_code] ?? 0.5 : 0.5;

export function selectBest(results: GeoApiResult[]): GeoApiResult {
  const ranked = results
    .map((r, apiOrder) => ({
      r,
      apiOrder,
      p: featurePriority(r),
      pop: r.population ?? -1,
    }))
    .sort((a, b) => b.p - a.p || b.pop - a.pop || a.apiOrder - b.apiOrder);
  return ranked[0].r;
}

const toInfoFromGeo = (r: GeoApiResult): LocationInfo => ({
  id: r.id ?? null,
  name: r.name,
  country: r.country ?? null,
  countryCode: r.country_code ?? null,
  latitude: r.latitude,
  longitude: r.longitude,
  timezone: r.timezone ?? null,
  elevation: r.elevation ?? null,
  featureCode: r.feature_code ?? null,
  population: r.population ?? null,
});

const toInfoFromRow = (row: LocationRow): LocationInfo => ({
  id: row.provider_location_id,
  name: row.name,
  country: row.country,
  countryCode: row.country_code,
  latitude: row.latitude,
  longitude: row.longitude,
  timezone: row.timezone,
  elevation: row.elevation,
  featureCode: row.feature_code,
  population: row.population,
});

/**
 * Resolve a place name to a selected location + alternatives.
 * One `location_search_cache` row per normalized query (30-day TTL): it stores
 * the full result list, which is what preserves the alternatives.
 */
export function createGeocodingService(deps: ServiceDeps) {
  return async function resolvePlace(place: string): Promise<ResolvedPlace> {
    const q = normalizeQuery(place);
    if (!q) throw invalidPlace('Place must not be empty.');

    const db: Database.Database = deps.db;
    const now = new Date();

    if (!deps.config.forceRefresh) {
      const cached = getSearchCache(db, q);
      if (cached && cached.expires_at > now.toISOString()) {
        const selectedRow = getLocationById(db, cached.selected_location_id);
        if (selectedRow) {
          const results: GeoApiResult[] = JSON.parse(cached.results_json);
          return {
            query: place,
            locationDbId: selectedRow.id,
            selected: toInfoFromRow(selectedRow),
            alternatives: results
              .filter((r) => r.id !== selectedRow.provider_location_id)
              .map(toInfoFromGeo),
            fromCache: true,
          };
        }
      }
    }

    const url =
      `${deps.config.geocodingBaseUrl}/search?name=${encodeURIComponent(q)}` +
      `&count=10&language=en&format=json`;
    const body = (await deps.fetchJson(url)) as { results?: GeoApiResult[] };
    const results = body?.results ?? [];

    if (results.length === 0) throw locationNotFound(place);

    const best = selectBest(results);
    const fetchedAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + deps.config.geocodeTtlMs).toISOString();

    const locationDbId = upsertLocation(db, best, q, fetchedAt, expiresAt);
    saveSearchCache(db, q, JSON.stringify(results), locationDbId, fetchedAt, expiresAt);

    return {
      query: place,
      locationDbId,
      selected: toInfoFromGeo(best),
      alternatives: results.filter((r) => r.id !== best.id).map(toInfoFromGeo),
      fromCache: false,
    };
  };
}
