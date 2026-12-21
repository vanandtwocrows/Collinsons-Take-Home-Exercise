import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSchema } from '../src/db/client';
import { loadConfig, type AppConfig } from '../src/config';
import type { FetchJson } from '../src/utils/http';

export function testDb(): Database.Database {
  const db = new Database(':memory:');
  execSchema(db);
  return db;
}

export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({
    DB_PATH: ':memory:',
    MAX_ATTEMPTS: '3',
    HTTP_TIMEOUT_MS: '5000',
    HTTP_BACKOFF_MS: '1',
    ...overrides,
  });
}

export const FIXTURES = join(fileURLToPath(new URL('.', import.meta.url)), 'fixtures');

/**
 * A fetchJson stub that serves recorded Open-Meteo responses for a place
 * (tests/fixtures/<place>/{geocoding,forecast,marine}.json) and records every
 * URL it was asked for, so cache tests can count upstream calls.
 */
export function fixtureFetcher(place: string): { fetchJson: FetchJson; urls: string[] } {
  const urls: string[] = [];
  const fetchJson: FetchJson = async (url: string) => {
    urls.push(url);
    let file: string;
    if (url.includes('geocoding-api')) file = 'geocoding.json';
    else if (url.includes('/v1/forecast')) file = 'forecast.json';
    else if (url.includes('/v1/marine')) file = 'marine.json';
    else throw new Error(`Unexpected URL: ${url}`);
    return JSON.parse(readFileSync(join(FIXTURES, place, file), 'utf-8'));
  };
  return { fetchJson, urls };
}
