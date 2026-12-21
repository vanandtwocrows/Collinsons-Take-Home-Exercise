import { describe, expect, it, vi } from 'vitest';
import type { FetchJson } from '../src/utils/http';
import { createFetcher } from '../src/utils/http';
import { createRankingService } from '../src/services/activityRanking';
import { fixtureFetcher, testConfig, testDb } from './helpers';

describe('caching (persist rather than calling the API on every request)', () => {
  it('first call fetches geocoding + forecast + marine once each; second call is fully cached', async () => {
    const db = testDb();
    const { fetchJson, urls } = fixtureFetcher('vienna');
    const rank = createRankingService({ db, config: testConfig(), fetchJson });

    await rank('Vienna');
    expect(urls).toHaveLength(3); // geocoding, forecast, marine

    await rank('Vienna');
    expect(urls).toHaveLength(3); // no new upstream calls
  });

  it('refetches only the source whose TTL has expired (forecast 3h vs marine 12h)', async () => {
    const db = testDb();
    const { fetchJson, urls } = fixtureFetcher('vienna');
    const rank = createRankingService({ db, config: testConfig(), fetchJson });

    await rank('Vienna');
    expect(urls).toHaveLength(3);

    // simulate the forecast snapshot going stale, marine still fresh
    db.prepare("UPDATE weather_snapshots SET expires_at = '2000-01-01T00:00:00.000Z' WHERE source = 'forecast'").run();

    await rank('Vienna');
    expect(urls).toHaveLength(4);
    expect(urls[3]).toContain('/v1/forecast');
  });

  it('forceRefresh (internal debug flag) bypasses all caches', async () => {
    const db = testDb();
    const { fetchJson, urls } = fixtureFetcher('vienna');
    const rank = createRankingService({
      db,
      config: testConfig({ FORCE_REFRESH: '1' }),
      fetchJson,
    });

    await rank('Vienna');
    await rank('Vienna');
    expect(urls).toHaveLength(6); // 3 upstream calls per request, no caching
  });

  it('persists raw payloads so they survive a restart', async () => {
    const db = testDb();
    const { fetchJson, urls } = fixtureFetcher('vienna');
    const rank = createRankingService({ db, config: testConfig(), fetchJson });
    await rank('Vienna');

    const rows = db
      .prepare("SELECT source, status, payload_json FROM weather_snapshots ORDER BY source")
      .all() as Array<{ source: string; status: string; payload_json: string }>;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.status).toBe('ok');
      expect(JSON.parse(row.payload_json)).toBeInstanceOf(Object);
    }

    // a brand-new service instance over the SAME database needs no upstream calls
    const freshFetcher = fixtureFetcher('vienna');
    const rank2 = createRankingService({ db, config: testConfig(), fetchJson: freshFetcher.fetchJson });
    await rank2('Vienna');
    expect(freshFetcher.urls).toHaveLength(0);

    // urls untouched too
    expect(urls).toHaveLength(3);
  });
});

describe('error handling (no stale fallback)', () => {
  it('errors after maxAttempts upstream failures (retry lives in the fetcher)', async () => {
    const db = testDb();
    const mock = vi.fn(async () => {
      throw new TypeError('network down');
    });
    vi.stubGlobal('fetch', mock);

    const fetchJson = createFetcher({ maxAttempts: 3, timeoutMs: 1000, backoffMs: 1 });
    const rank = createRankingService({ db, config: testConfig(), fetchJson });

    await expect(rank('Vienna')).rejects.toThrow(/Failed after 3 attempts/);
    expect(mock).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });

  it('rejects an empty place', async () => {
    const db = testDb();
    const { fetchJson } = fixtureFetcher('vienna');
    const rank = createRankingService({ db, config: testConfig(), fetchJson });
    await expect(rank('   ')).rejects.toThrow(/empty/i);
  });

  it('returns LOCATION_NOT_FOUND when geocoding has no match', async () => {
    const db = testDb();
    const fetchJson: FetchJson = async () => ({ results: [] });
    const rank = createRankingService({ db, config: testConfig(), fetchJson });
    await expect(rank('Xyzzytown')).rejects.toThrow(/No location found/);
  });
});
