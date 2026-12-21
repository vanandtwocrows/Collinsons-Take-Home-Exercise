import { rankDay } from '../domain/ranking/rank';
import type { ActivityScore } from '../domain/ranking/types';
import { weatherUnavailable } from '../utils/errors';
import { createForecastService } from './forecast';
import { createGeocodingService, type LocationInfo } from './geocoding';
import { createMarineService } from './marine';
import type { ServiceDeps } from './deps';

export interface ForecastWindow {
  startDate: string;
  endDate: string;
  timezone: string;
  days: number;
}

export interface DayRanking {
  date: string;
  activities: ActivityScore[];
}

export interface PlaceActivityRanking {
  query: string;
  resolvedLocation: LocationInfo;
  alternativeLocations: LocationInfo[];
  forecastWindow: ForecastWindow;
  days: DayRanking[];
  notes: string[];
}

/**
 * Assumptions surfaced with every response so consumers see the model's limits.
 */
const NOTES: string[] = [
  'Ranking is based on weather only (Open-Meteo): it does not know about terrain, ski resorts, coastlines or venues.',
  '"Next 7 days" starts today, in the location\'s local timezone.',
  'Surfing is marked NOT_APPLICABLE when the marine API returns no wave data for the location (typically inland).',
  'Indoor sightseeing scores rise when outdoor weather is poor — it is a recommendation, not a suitability measure.',
  'Skiing is capped low when there is no fresh snowfall: daily data cannot show snow base depth.',
  'Scores are heuristic (0-100, higher is better) computed from daily forecast data in metric units.',
];

/**
 * Main use-case: resolve place -> load/fetch cached data -> score 7 days.
 * Forecast (3h) and marine (12h) caches refresh independently; a failure of
 * either upstream fetch errors the request (no stale fallback).
 */
export function createRankingService(deps: ServiceDeps) {
  const resolvePlace = createGeocodingService(deps);
  const getForecast = createForecastService(deps);
  const getMarine = createMarineService(deps);

  return async function rankActivities(place: string): Promise<PlaceActivityRanking> {
    const resolved = await resolvePlace(place);
    const { latitude, longitude } = resolved.selected;

    const forecast = await getForecast(resolved.locationDbId, latitude, longitude);
    if (forecast.days.length === 0) {
      throw weatherUnavailable('empty forecast payload from Open-Meteo');
    }
    const marine = await getMarine(resolved.locationDbId, latitude, longitude);

    const marineByDate = new Map(marine.days.map((d) => [d.date, d]));
    const days: DayRanking[] = forecast.days.map((f) => ({
      date: f.date,
      activities: rankDay(f, marineByDate.get(f.date) ?? null),
    }));

    return {
      query: resolved.query,
      resolvedLocation: resolved.selected,
      alternativeLocations: resolved.alternatives,
      forecastWindow: {
        startDate: days[0].date,
        endDate: days[days.length - 1].date,
        timezone: forecast.timezone,
        days: days.length,
      },
      days,
      notes: NOTES,
    };
  };
}
