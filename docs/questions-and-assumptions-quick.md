# Questions & Assumptions — quick read

## PM questions (and the assumption we ran with)

- **Ranking shape?** → score every day × activity (0–100); caller sorts.
- **7 days includes today?** → yes, local timezone.
- **Weather-only?** → yes; "surfing not applicable" if no marine data.
- **Surfing skill level?** → recreational; ideal waves 0.5–2m, period ≥8s.
- **Indoor = suitability or "weather's bad, go inside"?** → the latter (floor ~20).
- **Ambiguous place names?** → auto-pick best match, always return alternatives.
- **Cache TTLs ok? (geocode 30d / forecast 3h / marine 12h)** → yes, config values.
- **API down?** → retry 3×, then error (no stale data).
- **Units/scale?** → metric, 0–100 + rating bands.
- **Free Open-Meteo ok?** → yes for now, attribution in README.

## Assumptions

- Daily data only (no hourly) — no snow depth/visibility; fresh snowfall + temp used for skiing.
- Marine null = inland → surfing N/A (verified: Vienna/Johannesburg/Innsbruck null; Cape Town/Sydney/Lisbon real data).
- Marine grid snaps to nearest sea point (coords may differ from town).
- Location auto-pick: populated places > population > API order.
- SQLite, raw payloads as JSON, per-source TTLs.
- Force refresh = internal debug flag, not in public API.
