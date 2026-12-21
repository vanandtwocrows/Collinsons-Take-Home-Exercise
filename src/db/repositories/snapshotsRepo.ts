import type Database from 'better-sqlite3';

export type SnapshotSource = 'forecast' | 'marine';

export interface SnapshotRow {
  id: number;
  location_id: number;
  source: SnapshotSource;
  requested_lat: number;
  requested_lon: number;
  resolved_lat: number | null;
  resolved_lon: number | null;
  timezone: string | null;
  forecast_days: number;
  payload_json: string;
  status: 'ok' | 'error';
  error_message: string | null;
  fetched_at: string;
  expires_at: string;
}

export type NewSnapshot = Omit<SnapshotRow, 'id'>;

/** Latest stored snapshot for a location + source (may be fresh or expired). */
export function latestSnapshot(
  db: Database.Database,
  locationId: number,
  source: SnapshotSource,
): SnapshotRow | undefined {
  return db
    .prepare(
      `SELECT * FROM weather_snapshots
       WHERE location_id = ? AND source = ?
       ORDER BY fetched_at DESC, id DESC LIMIT 1`,
    )
    .get(locationId, source) as SnapshotRow | undefined;
}

export function insertSnapshot(db: Database.Database, snapshot: NewSnapshot): void {
  db.prepare(
    `INSERT INTO weather_snapshots
        (location_id, source, requested_lat, requested_lon, resolved_lat, resolved_lon,
         timezone, forecast_days, payload_json, status, error_message, fetched_at, expires_at)
     VALUES
        (@location_id, @source, @requested_lat, @requested_lon, @resolved_lat, @resolved_lon,
         @timezone, @forecast_days, @payload_json, @status, @error_message, @fetched_at, @expires_at)`,
  ).run(snapshot);
}
