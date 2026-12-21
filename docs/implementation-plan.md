# Implementation Plan — Activity Ranking Service

Backend service: takes a place name, ranks how good the next 7 days are for
**skiing, surfing, outdoor sightseeing, indoor sightseeing**.
Stack: Node.js + TypeScript + GraphQL + SQLite. Weather data: Open-Meteo (free tier).

## 1. Scope decisions (locked in)

- **Daily forecasts only** — no hourly variables. (Tradeoff: no `snow_depth`/`visibility`/`cloud_cover`; scoring uses daily aggregates.)
- **Lean endpoint** — query takes only `place`. Disambiguation (country, admin1, alt count) is hard-coded/internal for now.
- **Response** — `resolvedLocation` + `alternativeLocations` (renamed from `alternatives`) + `forecastWindow` + `days` + `notes`. No `sources` block.
- **No `topActivity`** on a day — just `date` + `activities` array. Consumers can sort themselves.
- **No stale-on-error** — if upstream fetch fails after retries, return an error.
- **Retry** — up to 3 attempts per upstream call (geocoding, forecast, marine).
- **Force refresh** — internal only (env flag / function arg), never exposed in the GraphQL schema.
- **Two cache TTLs** — forecast and marine snapshots invalidated independently:
  - Geocoding: 30 days
  - Forecast: 3 hours
  - Marine: 12 hours

## 2. GraphQL API

```graphql
type Query {
  rankActivities(place: String!): PlaceActivityRanking!
}

type PlaceActivityRanking {
  query: String!                    # what the user searched for
  resolvedLocation: Location!        # the town we actually used
  alternativeLocations: [Location!]! # other matches, so caller can retry
  forecastWindow: ForecastWindow!   # nice to have
  days: [DayRanking!]!              # 7 days, chronological
  notes: [String!]                  # assumptions/limitations surfaced
}

type Location {
  id: Int
  name: String!
  country: String
  countryCode: String
  latitude: Float!
  longitude: Float!
  timezone: String
  elevation: Float
  featureCode: String
  population: Int
}

type ForecastWindow {
  startDate: String!
  endDate: String!
  timezone: String!
  days: Int!
}

type DayRanking {
  date: String!             # local date
  activities: [ActivityScore!]!
}

type ActivityScore {
  activity: Activity!       # SKIING | SURFING | OUTDOOR_SIGHTSEEING | INDOOR_SIGHTSEEING
  score: Int                # 0-100, null when not applicable
  rating: String            # EXCELLENT | GOOD | FAIR | POOR | NOT_APPLICABLE
  applicable: Boolean!
  reason: String            # short human explanation
  metrics: ActivityMetrics  # raw daily inputs used (auditable)
}

enum Activity { SKIING SURFING OUTDOOR_SIGHTSEEING INDOOR_SIGHTSEEING }
```

Notes:
- Caller picks the wrong town? `alternativeLocations` lets them retry with a more specific name.
- Rating bands: 70–100 EXCELLENT, 40–69 GOOD, 20–39 FAIR, 0–19 POOR, N/A NOT_APPLICABLE.
- `metrics` exposes the daily values used so scores are explainable/auditable.

## 3. Architecture

```
src/
  index.ts                 # start server
  graphql/
    schema.ts               # typeDefs + resolvers
    context.ts
  domain/
    ranking/
      types.ts
      ski.ts                # pure scoring functions
      surf.ts
      outdoor.ts
      indoor.ts
      rank.ts               # orchestrates per-day scoring
  services/
    geocoding.ts            # Open-Meteo geocoding + location selection
    forecast.ts             # Open-Meteo forecast fetch (daily)
    marine.ts               # Open-Meteo marine fetch (daily)
    activityRanking.ts      # use-case: resolve -> cache/fetch -> score
  db/
    client.ts               # sqlite
    schema.sql / migrations
    repositories/
      searchCacheRepo.ts    # location_search_cache
      snapshotsRepo.ts       # weather_snapshots
  config.ts                 # TTLs, base URLs, retry count, forceRefresh flag
  utils/
    http.ts                 # fetch with retry (3 attempts)
tests/
postman/                    # existing exploration collection
docs/                       # plan, assumptions, PM questions, notes
README.md
```

Design choice: scoring functions are **pure** (daily metrics in → score/reasons out);
all IO (HTTP/DB) lives at the edges. Easy to unit test.

## 4. Data model (SQLite)

**`locations`** — resolved places (denormalized from geocoding)
- `id` pk, `provider_location_id` (Open-Meteo geocoding id, nullable)
- `query_normalized`
- `name`, `country`, `country_code`, `latitude`, `longitude`, `timezone`,
  `elevation`, `feature_code`, `population`
- `raw_json` (full geocoding payload for traceability)
- `fetched_at`, `expires_at` (30 days)

**`location_search_cache`** — one record per search
- `id` pk, `query_normalized` (unique)
- `results_json` — the full geocoding result list, so `alternativeLocations` are preserved
- `selected_location_id` fk
- `fetched_at`, `expires_at` (30 days)

Rationale: same search never hits the geocoding API twice within 30 days; the
stored result already contains every alternative, so one record per search is enough.

**`weather_snapshots`** — persisted raw API responses
- `id` pk, `location_id` fk, `source` (`forecast` | `marine`)
- `requested_lat`, `requested_lon`, `resolved_lat`, `resolved_lon` (grid coords API returned)
- `timezone`, `forecast_days`, `payload_json`
- `fetched_at`, `expires_at`, `status`, `error_message`
- Latest-per-(location, source) lookup

## 5. Request flow

1. Normalize `place`. Check `location_search_cache` (30-day TTL).
   - Miss/expired → call Geocoding API (retry ≤3), persist one search record
     (results + selected location), upsert `locations`.
2. For the selected location, load latest snapshot per source.
   - Fresh (`expires_at > now`) → use cached payload.
   - Stale/missing → fetch from Open-Meteo (retry ≤3), persist, set TTL.
   - Forecast (3h) and marine (12h) refresh **independently**.
   - Fetch fails after retries → **error** (no stale fallback).
3. Map daily payloads → 7-day metrics → score 4 activities per day → respond.

## 6. Ranking rules (daily-only, weather-only)

All scores clamped 0–100, subscores + reasons returned. Inputs are daily fields:
`temperature_2m_max/min`, `apparent_temperature_max/min`, `precipitation_sum`,
`rain_sum`, `snowfall_sum`, `precipitation_hours`, `precipitation_probability_max`,
`wind_speed_10m_max`, `wind_gusts_10m_max`, `sunshine_duration`, `uv_index_max`,
`weather_code`; marine: `wave_height_max`, `wave_period_max`, `wave_direction_dominant`,
`wind_wave_height_max`, `swell_wave_height_max`.

### Skiing — weather suitability, not resort/lift status
- Snow (40%): fresh `snowfall_sum` ideal ~1–15cm + cold temps; no snow + warm → very low.
- Temp (25%): ideal max −10..−2°C; penalize >3°C (melt) and extreme cold.
- Wind/gust (20%): <20 km/h good, 20–40 fair, >45 poor.
- Conditions (15%): rain/freezing-rain/thunder penalties; sunshine slightly positive.

### Surfing — general recreational assumption
- **Gate:** marine wave data null/missing → `applicable=false`, `score=null`,
  reason "No marine data near location (likely inland)". (Verified live: Vienna,
  Johannesburg, Innsbruck, Zurich, Munich, Denver all return nulls.)
- Wave height (45%): ideal 0.5–2.0m; flat <0.3 poor; 2–3 challenging; >3.5 hazardous.
- Period (25%): ≥8s good, 6–8 fair, <5 choppy.
- Wind (15%): lower better (no coast orientation data — limitation).
- Weather comfort (15%): extreme cold/storm penalties.

### Outdoor sightseeing
- Precip (35%): 0mm best; penalize >1mm, heavy >5mm.
- Thermal comfort (30%): ideal apparent 15–25°C; penalize <5 or >32.
- Wind/gust (15%).
- Sun/conditions (20%): sunshine duration + weather code penalties (fog/thunder/overcast).

### Indoor sightseeing — "recommended because outdoor is poor" (assumption to confirm)
- Bad-weather drivers: precip (40%), thermal discomfort (25%), wind (15%), gloom/sky (20%).
- Floor ~20 (a nice day isn't *bad* for indoor, just less compelling), cap 100.

## 7. Location selection (hard-coded heuristic)

- Geocoding: `name=<place>`, `count=10`, `language=en`.
- Prefer populated places (`PPLC` > `PPLA` > `PPLA2` > `PPL` > others), then higher
  `population`, then API order.
- Always return `resolvedLocation` + `alternativeLocations`.

## 8. Testing

- **Unit (pure):** scoring functions — snowy cold calm → skiing high; hot rainy → skiing low;
  landlocked → surfing N/A; stormy → outdoor low / indoor high; mild sunny → outdoor high.
- **Location selection:** ambiguity (Vienna AT vs Vienna US), broad queries (Austria, South Africa).
- **Cache:** hit / miss / expiry per source (mock HTTP + temp SQLite); retry-then-error path.
- **Dedicated scenario tests** (in-depth, one per location):
  - **Cape Town** — coastal; marine data present; surfing scores; summer heat profile.
  - **Johannesburg** — landlocked; surfing N/A via null marine data.
  - **Vienna** — ambiguous geocoding (multiple Viennas) + landlocked; winter profile.
  - **Innsbruck** — alpine winter ski scenario; landlocked; surfing N/A.

## 9. Delivery / how we worked

- Small commits in order: docs/plan → schema+DB → geocoding+cache → scoring →
  resolver → tests → README.
- `docs/` holds this plan, the two PM question/assumption docs, and working notes.
- `README.md`: what/how to run/assumptions/limitations.
