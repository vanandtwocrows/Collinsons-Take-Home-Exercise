import type Database from 'better-sqlite3';
import type { AppConfig } from '../config';
import type { FetchJson } from '../utils/http';

/** Shared service dependencies — fetchJson is injectable for testing. */
export interface ServiceDeps {
  db: Database.Database;
  config: AppConfig;
  fetchJson: FetchJson;
}
