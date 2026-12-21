# Activity Weather Ranking

A backend service that takes a city or town and ranks how good the **next 7 days**
are for each of these activities:

- Skiing
- Surfing
- Outdoor sightseeing
- Indoor sightseeing

Weather data comes from [Open-Meteo](https://open-meteo.com/) (free tier, no API key).
Responses are **persisted in SQLite** rather than calling the API on every request.

Stack: **Node.js + TypeScript + GraphQL (Apollo) + SQLite (better-sqlite3)**.

## How to run

```bash
npm install
npm start          # http://localhost:4000/
```

Then open the GraphQL playground at http://localhost:4000/ and run:

```graphql
query {
  rankActivities(place: "Cape Town") {
    resolvedLocation { name country countryCode }
    alternativeLocations { name country countryCode featureCode }
    forecastWindow { startDate endDate timezone days }
    days {
      date
      activities {
        activity
        score
        rating
        applicable
        reason
      }
    }
    notes
  }
}
```

Other commands:

```bash
npm test           # vitest suite (39 tests; deterministic, runs on recorded fixtures)
npm run typecheck  # tsc --noEmit
npm run dev        # watch mode
```

### Configuration (env vars, all optional)

| Variable              | Default                                          | Meaning                                    |
| --------------------- | ------------------------------------------------ | ------------------------------------------ |
| `PORT`                | `4000`                                           | HTTP port                                  |
| `DB_PATH`             | `./data/weather.db`                              | SQLite file                                |
| `GEOCODE_TTL_DAYS`    | `30`                                             | Geocoding cache TTL                        |
| `FORECAST_TTL_HOURS`  | `3`                                              | Weather forecast cache TTL                 |
| `MARINE_TTL_HOURS`    | `12`                                             | Marine forecast cache TTL                  |
| `MAX_ATTEMPTS`        | `3`                                              | Total attempts per upstream call           |
| `FORCE_REFRESH`       | `0`                                              | **Internal debug flag** — bypass all caches. Deliberately not exposed in the GraphQL API. |

## How it works

1. **Resolve the place** — Open-Meteo Geocoding (`/v1/search`, top 10 matches).
   A hard-coded heuristic picks the best match: capitals/admin centres/countries
   over towns, then population, then API order. The response always includes
   `resolvedLocation` **and** `alternativeLocations`, so if the wrong town was
   picked the caller can retry with a more specific name.
2. **Load weather** — Open-Meteo daily forecast + daily marine forecast
   (waves). Marine data is fetched independently because wave models update on a
   different schedule (12–24h) than weather models (1–6h), so the two snapshots
   have different TTLs.
3. **Score each day** (0–100, deterministic, no ML) per activity, with a short
   human-readable reason and the raw metrics used, so every score is auditable.

## Data model & refresh

SQLite, three tables:

- `locations` — every place we've resolved (dedup by Open-Meteo geocoding id).
- `location_search_cache` — **one row per normalized search**: stores the full
  result list (which is what preserves the alternatives) and the selected location.
- `weather_snapshots` — raw persisted API payloads (`forecast` / `marine`), one
  row per fetch, with `fetched_at`, `expires_at` and per-source TTLs.

Read path per request: cached geocoding (30d) → cached forecast (3h) and marine
(12h) snapshots → if fresh, serve from SQLite; if stale/missing, fetch from
Open-Meteo and persist. Upstream failures retry up to `MAX_ATTEMPTS` and then
**error — no stale-data fallback** (a deliberate decision; see docs).

TTL defaults come from Open-Meteo's published model update frequencies
(see https://open-meteo.com/en/docs/model-updates).

## Scoring at a glance

| Activity              | Signal weights                                                                                        | Notable rules                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Skiing                | snow 40 · temp 25 · wind 20 · conditions 15                                                            | No fresh snow ⇒ capped at 19 (POOR): daily data can't see base depth, so we never claim "good skiing" without fresh snow. |
| Surfing               | wave height 45 · period 25 · wind 15 · comfort 15                                                      | **No marine data ⇒ NOT_APPLICABLE** (Open-Meteo returns null waves inland — verified). Flat <0.4m ⇒ POOR; >3m capped below GOOD (recreational lens). |
| Outdoor sightseeing   | precip 35 · thermal comfort 30 · wind 15 · sky 20                                                     | Thunderstorms cap at POOR; >10mm rain caps at 25.                                              |
| Indoor sightseeing    | precip 40 · thermal discomfort 25 · wind 15 · gloom 20, floor of 20                                    | Rises when outdoor weather is poor — it's a *recommendation*, not a suitability measure.      |

Rating bands: 70–100 EXCELLENT · 40–69 GOOD · 20–39 FAIR · 0–19 POOR · N/A NOT_APPLICABLE.

## Assumptions & open questions for the PM

The full reasoned list lives in [`docs/questions-and-assumptions.md`](docs/questions-and-assumptions.md)
(quick skimmable version: [`docs/questions-and-assumptions-quick.md`](docs/questions-and-assumptions-quick.md)).
The headlines:

- **Weather-only**: we don't know about ski resorts, coastlines or venues.
- **Next 7 days includes today**, in the location's local timezone.
- **Surfing = recreational** (ideal waves 0.5–2m, period ≥8s).
- **Indoor sightseeing = "recommended because outdoor is poor"** (to confirm).
- **Ambiguous names auto-pick** the best match, with alternatives returned.
- **TTLs** (30d / 3h / 12h) are config values; refresh policy would be a PM/commercial question.
- **Free Open-Meteo** usage with attribution (see below).

These assumptions are also surfaced at runtime in the `notes` field of every response.

## Tests

- `tests/scoring.test.ts` — pure scoring unit tests (powder day, landlocked surf, storm day, etc.)
- `tests/selection.test.ts` — geocoding selection heuristic (Vienna AT vs US, "Austria" the country vs a village in Mexico)
- `tests/cache.test.ts` — cache hit/miss/expiry per source, persistence across restarts, retry-then-error
- `tests/http.test.ts` — retry policy (5xx retried, 4xx not, gives up after max attempts)
- `tests/scenarios.test.ts` — **four dedicated location scenarios** on recorded live fixtures:
  Vienna (ambiguous + landlocked), Cape Town (coastal, surfing scores), Johannesburg
  (landlocked + no snow), Innsbruck (alpine ski town; honest low ski scores without fresh snow).

Fixtures were recorded from the live API on 2026-12-21 (`tests/fixtures/`), so the
scenario tests are deterministic — re-record with `postman/` collection calls if needed.

## Deliberate scope cuts

- No hourly variables (daily only) — keeps payloads small; costs us snow-depth/visibility.
- No disambiguation args on the endpoint (`countryCode` etc.) — the endpoint stays
  lean; alternatives in the response cover the retry case.
- No stale-data fallback on upstream failure — errors are explicit.
- No "best recent snowfall" window (`past_days`) for skiing — listed as a follow-up.

See `docs/implementation-plan.md` for the full plan, architecture and decision log.

## Working transcripts

- [Original OpenCode chat transcript](docs/OpenCode%20chat%20transcript.json)
- [Follow-up chat transcript v2](docs/Follow-up%20chat%20transcript%20v2.md), covering the review and subsequent improvements.

## Attribution

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0; free tier is
non-commercial). Location data via GeoNames. Marine model attributions:
Copernicus Marine Service, ECMWF, NOAA/NCEP, DWD.
