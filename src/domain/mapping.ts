import type { ForecastDayMetrics, MarineDayMetrics } from './ranking/types';

/**
 * Map raw Open-Meteo daily payloads onto our metric types.
 * Both APIs return parallel arrays keyed by `daily.time`; every value may be
 * null (the marine API returns all-null arrays for inland locations).
 */

export interface MappedForecast {
  timezone: string;
  days: ForecastDayMetrics[];
}

export interface MappedMarine {
  timezone: string;
  days: MarineDayMetrics[];
}

const at = (arr: unknown[] | undefined, i: number): number | null => {
  const v = arr?.[i];
  return typeof v === 'number' ? v : null;
};

export function mapForecastDaily(payload: any): MappedForecast {
  const timezone: string = payload?.timezone ?? 'GMT';
  const daily = payload?.daily;
  if (!daily?.time) return { timezone, days: [] };

  const days: ForecastDayMetrics[] = (daily.time as string[]).map((date, i) => ({
    date,
    weatherCode: at(daily.weather_code, i),
    tempMax: at(daily.temperature_2m_max, i),
    tempMin: at(daily.temperature_2m_min, i),
    apparentMax: at(daily.apparent_temperature_max, i),
    apparentMin: at(daily.apparent_temperature_min, i),
    precipSum: at(daily.precipitation_sum, i),
    rainSum: at(daily.rain_sum, i),
    snowfallSum: at(daily.snowfall_sum, i),
    precipHours: at(daily.precipitation_hours, i),
    precipProbMax: at(daily.precipitation_probability_max, i),
    windMax: at(daily.wind_speed_10m_max, i),
    gustsMax: at(daily.wind_gusts_10m_max, i),
    sunshineHours: (() => {
      const seconds = at(daily.sunshine_duration, i);
      return seconds != null ? seconds / 3600 : null;
    })(),
    uvIndexMax: at(daily.uv_index_max, i),
  }));

  return { timezone, days };
}

export function mapMarineDaily(payload: any): MappedMarine {
  const timezone: string = payload?.timezone ?? 'GMT';
  const daily = payload?.daily;
  if (!daily?.time) return { timezone, days: [] };

  const days: MarineDayMetrics[] = (daily.time as string[]).map((date, i) => ({
    date,
    waveHeightMax: at(daily.wave_height_max, i),
    wavePeriodMax: at(daily.wave_period_max, i),
    waveDirectionDominant: at(daily.wave_direction_dominant, i),
    windWaveHeightMax: at(daily.wind_wave_height_max, i),
    swellWaveHeightMax: at(daily.swell_wave_height_max, i),
  }));

  return { timezone, days };
}
