import { scoreIndoor } from './indoor';
import { scoreOutdoor } from './outdoor';
import { scoreSkiing } from './ski';
import { scoreSurfing } from './surf';
import type { ActivityScore, ForecastDayMetrics, MarineDayMetrics } from './types';

/**
 * Score all four activities for a single day.
 * Marine metrics are matched by date by the caller; null means "no marine data
 * for this day", which makes surfing not applicable.
 */
export function rankDay(
  forecast: ForecastDayMetrics,
  marine: MarineDayMetrics | null,
): ActivityScore[] {
  return [
    scoreSkiing(forecast),
    scoreSurfing(forecast, marine),
    scoreOutdoor(forecast),
    scoreIndoor(forecast),
  ];
}
