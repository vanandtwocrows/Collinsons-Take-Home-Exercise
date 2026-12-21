/**
 * Application-level errors with a stable `code` so callers (and the GraphQL
 * layer) can distinguish user-input problems from upstream/data problems.
 */
export class AppError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'AppError';
  }
}

export const invalidPlace = (detail: string): AppError =>
  new AppError(detail, 'INVALID_PLACE');

export const locationNotFound = (place: string): AppError =>
  new AppError(`No location found for "${place}". Try a more specific name.`, 'LOCATION_NOT_FOUND');

export const weatherUnavailable = (detail: string): AppError =>
  new AppError(`Weather data unavailable: ${detail}`, 'WEATHER_UNAVAILABLE');
