import { describe, expect, it } from 'vitest';
import { upsertLocation, getLocationById } from '../src/db/repositories/searchCacheRepo';
import { createForecastService } from '../src/services/forecast';
import { createMarineService } from '../src/services/marine';
import { scoreSkiing } from '../src/domain/ranking/ski';
import { scoreSurfing } from '../src/domain/ranking/surf';
import { scoreOutdoor } from '../src/domain/ranking/outdoor';
import { scoreIndoor } from '../src/domain/ranking/indoor';
import type { ForecastDayMetrics } from '../src/domain/ranking/types';
import { fixtureFetcher, testConfig, testDb } from './helpers';

describe('location refresh', () => {
  it('updates the existing row and refreshes weather when coordinates change', async () => {
    const db = testDb();
    const original = { id: 42, name: 'Town', latitude: 10, longitude: 20, population: 100 };
    const id = upsertLocation(db, original, 'town', '2026-01-01', '2026-02-01');
    const { fetchJson, urls } = fixtureFetcher('vienna');
    const deps = { db, config: testConfig(), fetchJson };
    const forecast = createForecastService(deps);
    const marine = createMarineService(deps);
    await forecast(id, 10, 20);
    await marine(id, 10, 20);

    const updated = { ...original, name: 'Updated Town', latitude: 11, population: 200 };
    expect(upsertLocation(db, updated, 'town', '2026-02-01', '2026-03-01')).toBe(id);
    expect(getLocationById(db, id)).toMatchObject({
      name: 'Updated Town', latitude: 11, population: 200,
      fetched_at: '2026-02-01', expires_at: '2026-03-01',
      raw_json: JSON.stringify(updated),
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM locations').get()).toEqual({ n: 1 });
    await forecast(id, 11, 20);
    await marine(id, 11, 20);
    expect(urls).toHaveLength(4);
    db.close();
  });
});

describe('missing weather measurements', () => {
  const complete: ForecastDayMetrics = {
    date: '2026-12-21', weatherCode: 1, tempMax: 20, tempMin: 10,
    apparentMax: 20, apparentMin: 10, precipSum: 0, rainSum: 0,
    snowfallSum: 5, precipHours: 0, precipProbMax: 0, windMax: 10,
    gustsMax: 15, sunshineHours: 10, uvIndexMax: 3,
  };
  const unknown: ForecastDayMetrics = {
    date: complete.date, weatherCode: null, tempMax: null, tempMin: null,
    apparentMax: null, apparentMin: null, precipSum: null, rainSum: null,
    snowfallSum: null, precipHours: null, precipProbMax: null, windMax: null,
    gustsMax: null, sunshineHours: null, uvIndexMax: null,
  };

  it('discounts incomplete outdoor forecasts and exposes unknown inputs', () => {
    const full = scoreOutdoor(complete);
    const partial = scoreOutdoor({ ...complete, precipSum: null, windMax: null });
    expect(partial.score!).toBeLessThan(full.score!);
    expect(partial.metrics).toMatchObject({ precipitation_mm: null, wind_max_kmh: null });
    expect(scoreOutdoor(unknown).score).toBe(0);
  });

  it('does not give unknown weather a positive score for other activities', () => {
    expect(scoreSkiing(unknown).score).toBe(0);
    expect(scoreIndoor(unknown).score).toBe(0);
    const marine = {
      date: complete.date, waveHeightMax: 1, wavePeriodMax: 9,
      waveDirectionDominant: null, windWaveHeightMax: null, swellWaveHeightMax: null,
    };
    expect(scoreSurfing(unknown, marine).score!).toBeLessThan(scoreSurfing(complete, marine).score!);
    expect(scoreSurfing(unknown, null).score).toBeNull();
  });
});
