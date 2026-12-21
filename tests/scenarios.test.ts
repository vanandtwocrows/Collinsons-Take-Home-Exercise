import { describe, expect, it } from 'vitest';
import { createRankingService } from '../src/services/activityRanking';
import { fixtureFetcher, testConfig, testDb } from './helpers';
import type { ActivityScore } from '../src/domain/ranking/types';

const ACTIVITIES = ['SKIING', 'SURFING', 'OUTDOOR_SIGHTSEEING', 'INDOOR_SIGHTSEEING'];

const find = (activities: ActivityScore[], activity: string): ActivityScore => {
  const s = activities.find((a) => a.activity === activity);
  if (!s) throw new Error(`missing activity ${activity}`);
  return s;
};

const rankPlace = async (place: string) => {
  const db = testDb();
  const { fetchJson } = fixtureFetcher(place);
  const rank = createRankingService({ db, config: testConfig(), fetchJson });
  return rank(place);
};

/** Structural invariants every ranked location must satisfy. */
const expectWellFormed = (result: Awaited<ReturnType<typeof rankPlace>>, place: string) => {
  expect(result.query).toBe(place);
  expect(result.days).toHaveLength(7);
  expect(result.forecastWindow.days).toBe(7);
  expect(result.forecastWindow.startDate).toBe(result.days[0].date);
  expect(result.forecastWindow.endDate).toBe(result.days[6].date);
  expect(result.notes.length).toBeGreaterThan(0);

  for (const day of result.days) {
    expect(day.activities).toHaveLength(4);
    expect(day.activities.map((a) => a.activity)).toEqual(ACTIVITIES);
    for (const a of day.activities) {
      if (a.applicable) {
        expect(a.score).not.toBeNull();
        expect(a.score!).toBeGreaterThanOrEqual(0);
        expect(a.score!).toBeLessThanOrEqual(100);
      } else {
        expect(a.score).toBeNull();
        expect(a.rating).toBe('NOT_APPLICABLE');
      }
      expect(a.reason.length).toBeGreaterThan(0);
    }
  }
};

describe('scenario: Vienna (ambiguous geocoding + landlocked)', () => {
  it('resolves to Vienna, Austria and offers US alternatives for retry', async () => {
    const result = await rankPlace('vienna');
    expectWellFormed(result, 'vienna');

    expect(result.resolvedLocation.name).toBe('Vienna');
    expect(result.resolvedLocation.countryCode).toBe('AT');
    expect(result.resolvedLocation.featureCode).toBe('PPLC');
    expect(result.alternativeLocations.length).toBeGreaterThan(0);
    expect(result.alternativeLocations.some((a) => a.countryCode === 'US')).toBe(true);
  });

  it('marks surfing NOT_APPLICABLE every day (marine API returns no wave data inland)', async () => {
    const result = await rankPlace('vienna');
    for (const day of result.days) {
      const surf = find(day.activities, 'SURFING');
      expect(surf.applicable).toBe(false);
      expect(surf.reason).toMatch(/inland/i);
    }
  });
});

describe('scenario: Cape Town (coastal, summer)', () => {
  it('resolves to Cape Town, South Africa', async () => {
    const result = await rankPlace('cape-town');
    expectWellFormed(result, 'cape-town');
    expect(result.resolvedLocation.countryCode).toBe('ZA');
    expect(result.resolvedLocation.name).toBe('Cape Town');
  });

  it('scores surfing on every day — marine data is present for coastal locations', async () => {
    const result = await rankPlace('cape-town');
    for (const day of result.days) {
      const surf = find(day.activities, 'SURFING');
      expect(surf.applicable).toBe(true);
      expect(surf.score).not.toBeNull();
      expect(surf.metrics!.wave_height_m).not.toBeNull();
    }
    // waves in the fixture range from ~1-3 m with 8-10 s periods:
    // at least one day should rank GOOD or better for recreational surfing
    const best = Math.max(
      ...result.days.map((d) => find(d.activities, 'SURFING').score ?? -1),
    );
    expect(best).toBeGreaterThanOrEqual(40);
  });
});

describe('scenario: Johannesburg (landlocked, summer thunderstorms)', () => {
  it('resolves to Johannesburg, South Africa', async () => {
    const result = await rankPlace('johannesburg');
    expectWellFormed(result, 'johannesburg');
    expect(result.resolvedLocation.countryCode).toBe('ZA');
  });

  it('marks surfing NOT_APPLICABLE every day', async () => {
    const result = await rankPlace('johannesburg');
    for (const day of result.days) {
      expect(find(day.activities, 'SURFING').applicable).toBe(false);
    }
  });

  it('caps skiing at POOR all week (no fresh snow in the forecast)', async () => {
    const result = await rankPlace('johannesburg');
    for (const day of result.days) {
      const ski = find(day.activities, 'SKIING');
      expect(ski.score!).toBeLessThanOrEqual(19);
    }
  });
});

describe('scenario: Innsbruck (alpine winter, ski town)', () => {
  it('resolves to Innsbruck, Austria over its airport and a US nature center', async () => {
    const result = await rankPlace('innsbruck');
    expectWellFormed(result, 'innsbruck');
    expect(result.resolvedLocation.name).toBe('Innsbruck');
    expect(result.resolvedLocation.countryCode).toBe('AT');
    expect(result.alternativeLocations).toHaveLength(2);
    expect(result.alternativeLocations.map((a) => a.featureCode).sort()).toEqual(['AIRP', 'PRK']);
  });

  it('keeps skiing honest: without fresh snowfall it stays POOR despite it being an alpine ski town', async () => {
    const result = await rankPlace('innsbruck');
    for (const day of result.days) {
      const ski = find(day.activities, 'SKIING');
      const snowfall = Number(ski.metrics!.snowfall_cm);
      if (snowfall === 0) {
        expect(ski.score!).toBeLessThanOrEqual(19);
      } else {
        expect(ski.score!).toBeGreaterThan(19);
      }
    }
  });

  it('marks surfing NOT_APPLICABLE every day (alpine, inland)', async () => {
    const result = await rankPlace('innsbruck');
    for (const day of result.days) {
      expect(find(day.activities, 'SURFING').applicable).toBe(false);
    }
  });
});
