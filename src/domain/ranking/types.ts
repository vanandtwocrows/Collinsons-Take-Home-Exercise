export type Activity = 'SKIING' | 'SURFING' | 'OUTDOOR_SIGHTSEEING' | 'INDOOR_SIGHTSEEING';

/** Daily weather inputs used for scoring (mapped from Open-Meteo's daily forecast). */
export interface ForecastDayMetrics {
  date: string;
  weatherCode: number | null;
  tempMax: number | null;      // °C
  tempMin: number | null;      // °C
  apparentMax: number | null;  // °C (feels-like)
  apparentMin: number | null; // °C
  precipSum: number | null;    // mm (rain + showers + snow water equivalent)
  rainSum: number | null;      // mm
  snowfallSum: number | null;  // cm of fresh snow
  precipHours: number | null;  // hours
  precipProbMax: number | null;// %
  windMax: number | null;      // km/h
  gustsMax: number | null;     // km/h
  sunshineHours: number | null;
  uvIndexMax: number | null;
}

/** Daily marine inputs (nulls everywhere when the location is inland). */
export interface MarineDayMetrics {
  date: string;
  waveHeightMax: number | null;       // m
  wavePeriodMax: number | null;       // s
  waveDirectionDominant: number | null; // ° (direction waves come from)
  windWaveHeightMax: number | null;   // m
  swellWaveHeightMax: number | null; // m
}

/** The scored output for one activity on one day. */
export interface ActivityScore {
  activity: Activity;
  /** 0-100, null when the activity is not applicable here. */
  score: number | null;
  rating: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR' | 'NOT_APPLICABLE';
  applicable: boolean;
  /** Short human-readable explanation of the main drivers. */
  reason: string;
  /** Raw inputs used, so scores are auditable. */
  metrics: Record<string, number | string | null> | null;
}
