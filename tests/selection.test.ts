import { describe, expect, it } from 'vitest';
import { normalizeQuery, selectBest } from '../src/services/geocoding';
import type { GeoApiResult } from '../src/db/repositories/searchCacheRepo';

describe('normalizeQuery', () => {
  it('trims, lowercases and collapses whitespace', () => {
    expect(normalizeQuery('   Cape    Town ')).toBe('cape town');
  });
});

describe('selectBest (location selection heuristic)', () => {
  it('prefers the populated capital over same-named US towns, regardless of API order', () => {
    const results: GeoApiResult[] = [
      { id: 1, name: 'Vienna', latitude: 33, longitude: -83, country_code: 'US', feature_code: 'PPLA2', population: 3777 },
      { id: 2, name: 'Vienna', latitude: 48.2, longitude: 16.3, country_code: 'AT', feature_code: 'PPLC', population: 1691468 },
    ];
    expect(selectBest(results).id).toBe(2);
  });

  it('prefers the country over tiny same-named towns for broad queries (e.g. "Austria")', () => {
    const results: GeoApiResult[] = [
      { id: 1, name: 'Austria', latitude: 16.4, longitude: -93.3, country_code: 'MX', feature_code: 'PPL', population: 100 },
      { id: 2, name: 'Austria', latitude: 47.3, longitude: 13.3, country_code: 'AT', feature_code: 'PCLI' },
    ];
    expect(selectBest(results).id).toBe(2);
  });

  it('breaks feature-code ties by population (Johannesburg ZA vs US)', () => {
    const results: GeoApiResult[] = [
      { id: 1, name: 'Johannesburg', latitude: 35.3, longitude: -117.6, country_code: 'US', feature_code: 'PPL', population: 1072 },
      { id: 2, name: 'Johannesburg', latitude: -26.2, longitude: 28.04, country_code: 'ZA', feature_code: 'PPL', population: 993800 },
    ];
    expect(selectBest(results).id).toBe(2);
  });

  it('never picks airports, capes or parks over populated places', () => {
    const results: GeoApiResult[] = [
      { id: 1, name: 'Innsbruck Airport', latitude: 47.2, longitude: 11.3, country_code: 'AT', feature_code: 'AIRP' },
      { id: 2, name: 'Innsbruck', latitude: 47.26, longitude: 11.39, country_code: 'AT', feature_code: 'PPLA', population: 132493 },
      { id: 3, name: 'Innsbruck Nature Center', latitude: 45.07, longitude: -93.2, country_code: 'US', feature_code: 'PRK' },
    ];
    expect(selectBest(results).id).toBe(2);
  });
});
