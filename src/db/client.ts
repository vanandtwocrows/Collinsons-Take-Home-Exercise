import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

/**
 * SQLite schema. Three tables:
 *
 *  locations            — every place we've ever resolved + scored (dedup by Open-Meteo id)
 *  location_search_cache— one row per normalized search: the full result list (which is
 *                         what preserves the alternatives) + the location we picked
 *  weather_snapshots    — raw persisted Open-Meteo responses (forecast + marine),
 *                         one row per fetch, with per-source TTLs
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_location_id INTEGER,
  query_normalized TEXT NOT NULL,
  name TEXT NOT NULL,
  country TEXT,
  country_code TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  timezone TEXT,
  elevation REAL,
  feature_code TEXT,
  population INTEGER,
  raw_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_locations_provider_id
  ON locations(provider_location_id) WHERE provider_location_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS location_search_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  query_normalized TEXT NOT NULL UNIQUE,
  results_json TEXT NOT NULL,
  selected_location_id INTEGER NOT NULL REFERENCES locations(id),
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS weather_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  source TEXT NOT NULL CHECK (source IN ('forecast', 'marine')),
  requested_lat REAL NOT NULL,
  requested_lon REAL NOT NULL,
  resolved_lat REAL,
  resolved_lon REAL,
  timezone TEXT,
  forecast_days INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error')),
  error_message TEXT,
  fetched_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snapshots_latest
  ON weather_snapshots(location_id, source, fetched_at DESC);
`;

export function execSchema(db: Database.Database): void {
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
}

export function openDb(dbPath: string): Database.Database {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  execSchema(db);
  return db;
}
