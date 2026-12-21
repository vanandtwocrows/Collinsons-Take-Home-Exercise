import { describe, expect, it } from 'vitest';
import { scoreIndoor } from '../src/domain/ranking/indoor';
import { scoreOutdoor } from '../src/domain/ranking/outdoor';
import { scoreSkiing } from '../src/domain/ranking/ski';
import { scoreSurfing } from '../src/domain/ranking/surf';
import type {
  ForecastDayMetrics,
  MarineDayMetrics,
} from '../src/domain/ranking/types';

const baseDay = (over: Partial<ForecastDayMetrics>): ForecastDayMetrics => ({
  date: '2026-12-21',
  weatherCode: 1,
  tempMax: 10,
  tempMin: 5,
  apparentMax: 10,
  apparentMin: 5,
  precipSum: 0,
  rainSum: 0,
  snowfallSum: 0,
  precipHours: 0,
  precipProbMax: 0,
  windMax: 10,
  gustsMax: 15,
  sunshineHours: 8,
  uvIndexMax: 3,
  ...over,
});

const marineDay = (over: Partial<MarineDayMetrics>): MarineDayMetrics => ({
  date: '2026-12-21',
  waveHeightMax: 1,
  wavePeriodMax: 8,
  waveDirectionDominant: 200,
  windWaveHeightMax: 0.5,
  swellWaveHeightMax: 0.8,
  ...over,
});

describe('skiing', () => {
  it('scores a powder day with cold temps and light wind highly', () => {
    const s = scoreSkiing(
      baseDay({
        weatherCode: 3,
        tempMax: -5,
        tempMin: -12,
        apparentMax: -8,
        snowfallSum: 10,
        precipSum: 10,
        precipProbMax: 80,
        windMax: 10,
        gustsMax: 20,
        sunshineHours: 6,
      }),
    );
    expect(s.score).not.toBeNull();
    expect(s.score!).toBeGreaterThanOrEqual(70);
    expect(s.rating).toBe('EXCELLENT');
  });

  it('scores a warm rainy day as POOR', () => {
    const s = scoreSkiing(
      baseDay({
        weatherCode: 63,
        tempMax: 15,
        rainSum: 8,
        precipSum: 8,
        precipHours: 5,
        precipProbMax: 90,
        sunshineHours: 2,
      }),
    );
    expect(s.score).toBeLessThanOrEqual(19);
    expect(s.rating).toBe('POOR');
  });

  it('never scores above POOR when there is no fresh snow (base depth is unknowable)', () => {
    const s = scoreSkiing(
      baseDay({
        weatherCode: 1,
        tempMax: -8,
        tempMin: -14,
        snowfallSum: 0,
        windMax: 5,
        gustsMax: 8,
        sunshineHours: 10,
      }),
    );
    expect(s.score).toBeLessThanOrEqual(19);
    expect(s.rating).toBe('POOR');
  });
});

describe('surfing', () => {
  it('is NOT_APPLICABLE without marine data (inland)', () => {
    const s = scoreSurfing(baseDay({}), null);
    expect(s.applicable).toBe(false);
    expect(s.score).toBeNull();
    expect(s.rating).toBe('NOT_APPLICABLE');
  });

  it('is NOT_APPLICABLE when the marine API returned null waves', () => {
    const s = scoreSurfing(baseDay({}), marineDay({ waveHeightMax: null, wavePeriodMax: null }));
    expect(s.applicable).toBe(false);
    expect(s.score).toBeNull();
  });

  it('scores clean waist-to-head-high waves with light wind highly', () => {
    const s = scoreSurfing(
      baseDay({ apparentMax: 20, windMax: 10 }),
      marineDay({ waveHeightMax: 1.5, wavePeriodMax: 9 }),
    );
    expect(s.score).toBeGreaterThanOrEqual(90);
    expect(s.rating).toBe('EXCELLENT');
  });

  it('caps flat days at POOR regardless of sun and warmth', () => {
    const s = scoreSurfing(
      baseDay({ apparentMax: 25, windMax: 5 }),
      marineDay({ waveHeightMax: 0.2, wavePeriodMax: 4 }),
    );
    expect(s.score!).toBeLessThanOrEqual(19);
    expect(s.rating).toBe('POOR');
  });

  it('caps expert-size waves below GOOD (recreational ranking)', () => {
    const s = scoreSurfing(
      baseDay({ apparentMax: 15, windMax: 30 }),
      marineDay({ waveHeightMax: 4.5, wavePeriodMax: 12 }),
    );
    expect(s.score!).toBeLessThanOrEqual(39);
  });
});

describe('outdoor sightseeing', () => {
  it('scores a mild sunny dry day highly', () => {
    const s = scoreOutdoor(baseDay({ apparentMax: 20, sunshineHours: 10, windMax: 10 }));
    expect(s.score!).toBeGreaterThanOrEqual(90);
    expect(s.rating).toBe('EXCELLENT');
  });

  it('caps thunderstorm days at POOR', () => {
    const s = scoreOutdoor(
      baseDay({
        weatherCode: 95,
        precipSum: 20,
        precipProbMax: 95,
        precipHours: 10,
        apparentMax: 8,
        windMax: 45,
        gustsMax: 60,
        sunshineHours: 0,
      }),
    );
    expect(s.score!).toBeLessThanOrEqual(19);
    expect(s.rating).toBe('POOR');
  });

  it('caps heavy-rain days (no thunder) at FAIR', () => {
    const s = scoreOutdoor(
      baseDay({
        weatherCode: 63,
        precipSum: 15,
        precipProbMax: 90,
        precipHours: 8,
        apparentMax: 20,
        sunshineHours: 4,
        windMax: 10,
      }),
    );
    expect(s.score!).toBeLessThanOrEqual(25);
    expect(s.score!).toBeGreaterThan(0);
  });
});

describe('indoor sightseeing', () => {
  it('scores high on a storm day (recommended because outdoor is poor)', () => {
    const s = scoreIndoor(
      baseDay({
        weatherCode: 95,
        precipSum: 20,
        precipProbMax: 95,
        precipHours: 10,
        apparentMax: 8,
        windMax: 45,
        gustsMax: 60,
        sunshineHours: 0,
      }),
    );
    expect(s.score!).toBeGreaterThanOrEqual(70);
    expect(s.rating).toBe('EXCELLENT');
  });

  it('stays low on a beautiful day (floor 20, never "bad")', () => {
    const s = scoreIndoor(baseDay({ apparentMax: 20, sunshineHours: 10, windMax: 5, gustsMax: 8 }));
    expect(s.score!).toBeLessThanOrEqual(30);
    expect(s.score!).toBeGreaterThanOrEqual(20);
  });

  it('outdoor and indoor scores move in opposite directions on the same days', () => {
    const stormy = baseDay({ weatherCode: 95, precipSum: 20, apparentMax: 8, windMax: 45, gustsMax: 60, sunshineHours: 0 });
    const sunny = baseDay({ apparentMax: 20, sunshineHours: 10, windMax: 5, gustsMax: 8 });
    expect(scoreIndoor(stormy).score!).toBeGreaterThan(scoreIndoor(sunny).score!);
    expect(scoreOutdoor(stormy).score!).toBeLessThan(scoreOutdoor(sunny).score!);
  });
});
