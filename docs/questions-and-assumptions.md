# Questions & Assumptions (in-depth)

Everywhere we'd normally ask a product manager, the question is listed below with
the assumption we went with for this exercise. Each assumption is also implemented
or surfaced in the service (README / response `notes`).

## Product questions

### 1. What does "rank how good the next 7 days will be" mean exactly?
**Question:** Do you want the best *day* per activity, the best *activity* per day,
or a score for every day × activity?
**Assumption taken:** Every day gets a score for every activity (0–100 + rating).
This supports both views — consumers can sort by day or by activity themselves.
We deliberately return a flat, flexible structure rather than pre-ranking.

### 2. Should "next 7 days" include today?
**Question:** Today, or tomorrow through day 7?
**Assumption taken:** The 7 calendar days starting today, in the location's local
timezone (matches Open-Meteo's default daily response with `timezone=auto`).

### 3. Is ranking based only on weather?
**Question:** In the real world we'd also want terrain (is there a ski resort?),
coastline (can you surf at all?), venue availability (are there indoor attractions?).
The brief only mentions Open-Meteo — is weather-only intended?
**Assumption taken:** Weather-only. Skiing/surfing scores are "weather suitability",
not "is this possible here". One exception: if the marine API has no wave data for
a location (inland), we mark surfing **not applicable** rather than scoring it.

### 4. What skill level is the surfing ranking for?
**Question:** Ideal wave height depends heavily on the surfer (beginner vs advanced).
**Assumption taken:** General recreational surfing — ideal wave height 0.5–2.0m,
period ≥8s. Configurable in the scoring module if this changes.

### 5. Is indoor sightseeing scored as "suitability" or as "recommended because the weather is bad"?
**Question:** Indoor sightseeing is possible on any day; a literal suitability score
would be near-constant and useless.
**Assumption taken:** Indoor score *rises when outdoor conditions are poor* (rain,
thermal discomfort, wind, gloom), with a floor (~20) so nice days are "less
compelling", not "bad". This makes the four scores together a recommendation set.

### 6. Should ambiguous place names auto-pick or require disambiguation?
**Question:** "Vienna" matches Vienna (AT) and Vienna (GA/IL/MO/VA, US); "Austria"
matches a country and places named Austria in Mexico/Philippines. Auto-picking risks
ranking the wrong town; requiring disambiguation adds friction.
**Assumption taken:** Auto-pick the best match (populated place > higher population >
API order), but always return `resolvedLocation` and `alternativeLocations` so the
caller can see what was used and retry with a more specific name. A future iteration
could add optional filters (`countryCode`) — deliberately not in the lean v1 endpoint.

### 7. Are the cache/refresh intervals acceptable?
**Question:** We cache geocoding (30 days), forecast (3h) and marine (12h) separately.
If Open-Meteo were a paid API, or if freshness SLAs existed, these numbers matter.
**Assumption taken:** 30 days / 3 hours / 12 hours, based on Open-Meteo's published
model update frequencies (weather models update hourly–6-hourly; marine products
12–24-hourly). All TTLs are config values. Two separate TTLs also mean a cheaper,
faster read path — we only refresh what's actually stale.

### 8. What should happen if the weather API is down?
**Question:** Serve stale data with a warning, or fail?
**Assumption taken:** **Fail with an error** after 3 retry attempts — no stale-on-error.
We retry up to 3 times per upstream call before giving up.

### 9. What units and scale should scores use?
**Question:** Metric vs imperial; 0–100 vs 0–10 vs labels.
**Assumption taken:** Metric (°C, km/h, mm/cm, m) and 0–100 scores with rating
bands (70–100 EXCELLENT, 40–69 GOOD, 20–39 FAIR, 0–19 POOR, N/A NOT_APPLICABLE).

### 10. Is free Open-Meteo usage acceptable?
**Question:** The free tier is non-commercial with rate limits; production/commercial
use needs a paid key.
**Assumption taken:** Free tier, no API key, attribution in the README. Base URLs
are config values so a commercial endpoint could be swapped in.

## Technical assumptions

- **Daily data only** (no hourly): keeps payloads small and matches the 7-day ask.
  Tradeoff: no snow depth / visibility / cloud cover; skiing uses fresh snowfall +
  temperature instead of base depth.
- **Marine null = no surf**: verified live — inland locations (Vienna, Johannesburg,
  Innsbruck, Munich, Zurich, Denver) return null wave data; coastal ones (Cape Town,
  Lisbon, Sydney) return values. We treat "no marine data" as "surfing not
  applicable here" rather than "calm seas".
- **Marine grid snapping**: the marine API returns the nearest sea grid point, which
  can be a few km offshore — its coordinates may differ from the town's. We use the
  town's coordinates for weather and accept the marine grid's for waves.
- **Location auto-selection** hard-coded heuristic: populated places (`PPLC`/`PPLA`/
  `PPLA2`/`PPL`) preferred, then population, then API order.
- **Persistence**: SQLite, raw API payloads stored as JSON with per-source TTLs —
  simple, inspectable, and the refresh story is explicit.
- **Retry**: up to 3 attempts per upstream call, then error.
- **Force refresh**: exists as an internal debug flag (config/env), never exposed in
  the public GraphQL endpoint.
