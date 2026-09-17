# Address geocoder (geo.admin.ch)

**Date:** 2026-09-17
**Status:** accepted
**Authoritative product spec:** [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Datenfluss → Datentransformation → Geokodierung*
**Field names and types:** [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)
**Amends:** `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md` §4 (production geocoding is no longer a no-op; the default remains “use source coordinates when present”)

This spec is the implementation contract for the shared address geocoder. It fills missing WGS84 coordinates from `adresse` so quartier assignment and map pins can run. It does not replace GZ map-marker enrichment or Open Data coordinates.

Hard rules unchanged: `core/src/chreisplus/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains `core/beispiel-stadt`. Tests and CI perform no network requests. `assign_quartier(lat, lon, geojson)` remains the only point-in-polygon implementation.

---

## 1. Goal

After a pipeline run, every Treffpunkt and Aktivität that has a non-empty `adresse` and no source coordinates receives finite WGS84 `lat`/`lon` when geo.admin.ch SearchServer returns **exactly one** allowed-origin result. Quartier, Kreis, and `ausserhalb_perimeter` are then computed by the existing transform. Ambiguous, missing, implausible, or failed lookups leave geo null, warn in the run report, and do not block sibling records.

Success is the acceptance tests in §9, run offline in CI.

## 2. Non-goals (this slice)

- Client-side or map-click geocoding
- Geocoding Ressourcen or Organisationen
- Fuzzy matching of names or addresses to known Treffpunkte
- Per-source opt-in YAML (`geocode: true`)
- Changing `prepare_source_geo`, `geo.required`, crawl enrichments, or map/filter resolvers
- Committing generated instance data or geocoder cache
- A GeoAdmin API key (the SearchServer endpoint used here does not require one)

## 3. Decisions

| Topic | Choice |
|---|---|
| Provider | geo.admin.ch SearchServer |
| Who is geocoded | Every `treffpunkt` and `aktivitaet` with non-empty `adresse` and **both** `lat` and `lon` missing |
| Source coordinates | Always win; geocoder is not called when both are present |
| Match rule | Exactly one result among allowed origins |
| Allowed origins | `address`, `gazetteer`, `swissnames` |
| Rejected origins | `zipcode`, `gg25`, `district`, `kantone`, `parcel` (too coarse for a pin) |
| Hit cache | Until the normalized address changes |
| `geocode_miss` cache | 7 days |
| `geocode_ambiguous` / `geocode_implausible` cache | 30 days |
| `geocode_error` | Not cached |
| Opt-in | Always on; no register flag |
| CRS | Store WGS84 (EPSG:4326) only. Never treat LV95 `x`/`y` as lat/lon |

## 4. Architecture

Geocoding is a generic transform step, not a source feature.

```
map → normalize → geocode → prepare_source_geo (if source.geo) → assign_quartier → validate
```

Units:

| File | Responsibility |
|------|----------------|
| `core/src/chreisplus/geo/geocode.py` | `GeoLookup`, `Geocoder` protocol, address key, `apply_geocode` |
| `core/src/chreisplus/geo/geoadmin.py` | SearchServer HTTP adapter |
| `core/src/chreisplus/geo/geocode_cache.py` | File cache wrapper |
| `core/src/chreisplus/transform/pipeline.py` | Call `apply_geocode` after normalize; drop redundant `geo_missing` after `prepare_source_geo` |
| `core/src/chreisplus/runner.py` | Load existing canonical JSON once per record before `transform_record`; pass or withhold the geocoder; reuse that document for `_carry_follow_fields`; aggregate report counters |
| `core/src/chreisplus/report.py` | Optional `geocode` block on the source entry |
| `core/fixtures/geocode/` | Saved SearchServer JSON |
| `core/tests/geo/` | Adapter, cache, CRS, and apply tests |

`transform_record` gains `geocoder: Geocoder | None = None`. `None` skips geocoding so existing fixture tests stay network-free. The runner passes a cached GeoAdmin client except as in §4.2.

`apply_geocode(doc, entitaet, geocoder) -> tuple[dict, list[RecordIssue], GeoLookup | None]` is the only function `pipeline.py` calls. The third value is `None` when the lookup was skipped. `TransformOutcome` stores that value as `geocode` so the runner can count hits, misses, and cache hits without changing `RecordIssue`.

### 4.1 Protocol

```python
from typing import Literal, Protocol

@dataclass(frozen=True)
class GeoLookup:
    kind: Literal["hit", "miss", "ambiguous", "implausible", "error"]
    lat: float | None = None
    lon: float | None = None
    origin: str | None = None
    label: str | None = None
    message: str = ""
    from_cache: bool = False

class Geocoder(Protocol):
    def geocode(self, address: str) -> GeoLookup: ...
```

A `hit` must carry finite WGS84 `lat` and `lon`. Other kinds leave `lat`/`lon` as `None`.

### 4.2 When `apply_geocode` runs

Skip (return the document unchanged, no issue, `geocode=None`) when any of:

- `geocoder` is `None`
- entity is not `treffpunkt` or `aktivitaet`
- `adresse` is missing, not a string, or empty after trim
- `lat` is not `None` **or** `lon` is not `None` (incomplete pairs stay a `prepare_source_geo` problem)

Otherwise call `geocoder.geocode(adresse)`, copy `lat`/`lon` onto the document only for `kind == "hit"`, and emit one `RecordIssue` for every non-hit kind (`fields=("lat", "lon")`, `severity="warn"`).

After `apply_geocode`, `transform_record` `setdefault`s `lat`/`lon` to `null` for `treffpunkt`/`aktivitaet` so schema-required keys exist when source mappings omit them.

The runner does not pass a geocoder for a record whose already-stored canonical document has `manuell_bearbeitet: true`. Upsert already refuses to overwrite those files; skipping the lookup avoids a wasted GeoAdmin call whose result would be discarded.

Today `entity_index.get(external_id)` and the disk read of that JSON happen **after** `transform_record`, and only for `skipped_follow` records (`runner.py` `_carry_follow_fields`). The geocoder gate needs the same `existing` document **before** `transform_record`. Do not add a second disk read. Hoist the lookup once, immediately after `external_id` is known and before `transform_record`:

1. `existing_path = entity_index.get(external_id)`
2. If a path exists, `existing = json.loads(...)` once
3. Pass `geocoder=None` when `existing` is a dict and `existing.get("manuell_bearbeitet")` is true; otherwise pass the cached GeoAdmin client
4. After a successful transform, reuse that same `existing` for `_carry_follow_fields` when `external_id in batch.skipped_follow` — do not read the file again

`apply_geocode` itself stays unaware of stored documents. The gate is a runner concern.

### 4.3 GeoAdmin adapter

Endpoint:

```text
https://api3.geo.admin.ch/rest/services/api/SearchServer
```

Query:

| Param | Value |
|---|---|
| `searchText` | address after trim + whitespace collapse (case preserved) |
| `type` | `locations` |
| `origins` | `address,gazetteer,swissnames` |
| `sr` | `4326` |
| `limit` | `5` |

HTTP uses the existing `chreisplus.adapters.http.get` and instance `http.yml` (User-Agent, timeout, retries, rate limit, robots). The adapter takes `fetch: Callable[[str], bytes]` so tests inject fixture bytes; production binds `get`.

Allowed-origin results are those whose `attrs.origin` is one of `address`, `gazetteer`, `swissnames`. Other origins in the payload are ignored.

| Allowed-origin count | Kind |
|---|---|
| 1 | `hit` if the coordinate pass in §4.4 succeeds, else `implausible` |
| 0 | `miss` |
| 2 or more | `ambiguous` (no score-gap exception; `limit=5` is only for detecting multiplicity) |

HTTP, robots, JSON parse, or missing `results` list → `error`, not cached.

### 4.4 Coordinate pass (mandatory)

Never store a value whose magnitude looks like LV95 as WGS84.

1. If `attrs.lat` and `attrs.lon` are both finite and in WGS84 ranges (`lat` ∈ [-90, 90], `lon` ∈ [-180, 180]), use them as `(lat, lon)`.
2. Else collect numeric `attrs.x` and `attrs.y`. Identify LV95 by magnitude, not by attribute name: easting is the value in `[2_400_000, 2_900_000]`, northing the value in `[1_000_000, 1_400_000]`. Convert with `pyproj` `EPSG:2056` → `EPSG:4326`. Add `pyproj` to `core/pyproject.toml`.
3. Else, if both values are already in WGS84 ranges, assign latitude to the value in `[45.80, 47.85]` when the other is in `[5.90, 10.55]`; if that pairing is unique, use it. Otherwise `implausible`.
4. The resulting pair must be finite WGS84 **and** inside the Switzerland envelope below. Otherwise `implausible`.

Switzerland envelope (sanity check, not a publication filter):

```text
min_lat: 45.80
max_lat: 47.85
min_lon:  5.90
max_lon: 10.55
```

A unique GeoAdmin hit in Winterthur is stored. A unique hit that `prepare_source_geo` then rejects because the **source** declared Zürich `geo.bounds` is still `geo_implausible` from that existing step. Sources without `geo:` keep the point; `assign_quartier` sets `ausserhalb_perimeter` as today.

### 4.5 Cache

Directory: `<instance>/state/cache/geocode/`. Not committed. Add `**/state/cache/` to `.gitignore` (current `state/*.json` patterns are not recursive).

Cache key: SHA-256 hex of UTF-8 `geoadmin-searchserver:1:` plus the normalized address. Bump `:1` to `:2` if conversion or origin rules change.

Address normalization for the key only: Unicode NFKC, trim, collapse any whitespace to a single space, `casefold`. The HTTP `searchText` is trim + whitespace collapse only.

File body (canonical JSON serialization already used by the store: sorted keys, two-space indent, UTF-8, trailing newline):

```json
{
  "address_normalized": "gubelstrasse 10 8050 zürich",
  "geocoder": "geoadmin-searchserver",
  "kind": "hit",
  "label": "Gubelstrasse 10 8050 Zürich",
  "lat": 47.4078,
  "lon": 8.5457,
  "origin": "address",
  "stored_at": "2026-09-17T19:00:00+02:00",
  "ttl_days": null,
  "version": 1
}
```

| Kind | `ttl_days` | Replay |
|---|---|---|
| `hit` | `null` | forever, until the normalized address (and therefore the key) changes |
| `miss` | `7` | until `stored_at + 7 days` is strictly before runner `now` |
| `ambiguous` | `30` | until `stored_at + 30 days` |
| `implausible` | `30` | until `stored_at + 30 days` |
| `error` | — | never written |

Expired files are ignored and overwritten on the next lookup. Corrupt files are treated as a cache miss and not counted as `from_cache`.

`CachedGeocoder` wraps any `Geocoder`, creates the cache directory if needed, sets `from_cache=True` on replay, and writes the cache on live lookups. Cache writes happen on `--dry-run` as well: the cache is not canonical content, and a dry run must not hammer GeoAdmin.

TTL comparison uses the runner’s `now` datetime, not `datetime.now()` inside the cache module.

## 5. Errors and run report

Geocoding is best-effort. A failed lookup never fails the source by itself and never blocks siblings.

| `GeoLookup.kind` | `RecordIssue.kind` | Cached | Severity |
|---|---|---|---|
| `miss` | `geocode_miss` | 7 days | warn |
| `ambiguous` | `geocode_ambiguous` | 30 days | warn |
| `implausible` | `geocode_implausible` | 30 days | warn |
| `error` | `geocode_error` | no | warn |

Empty `adresse` does not call GeoAdmin and does not emit an issue.

`prepare_source_geo` stays unchanged: when both `lat` and `lon` are `None` it still emits `geo_missing`. Duplicate suppression is a pipeline-only filter in `transform_record`, after both steps:

```python
doc, geocode_issues, lookup = apply_geocode(doc, source.entitaet, geocoder)
issues = list(geocode_issues)
if source.geo is not None:
    doc, geo_issues = prepare_source_geo(doc, source.geo)
    if any(i.kind.startswith("geocode_") for i in geocode_issues):
        geo_issues = [i for i in geo_issues if i.kind != "geo_missing"]
    issues.extend(geo_issues)
```

A geocode non-hit therefore yields exactly one geo-null alert (`geocode_miss` / `geocode_ambiguous` / `geocode_implausible` / `geocode_error`), not `geo_missing` as well. Other `prepare_source_geo` kinds (`geo_invalid`, `geo_implausible`) are never dropped. A `geo:` source that was not sent to the geocoder (no address, incomplete pair, or `geocoder is None`) still gets `geo_missing` as today.

`geo.required` is unchanged: it still means “this batch ended with zero finite coordinates,” not “GeoAdmin had an outage.” GZ and Open Data sources keep their own coordinates, so they do not depend on this geocoder.

Source report block, omitted when no lookup was attempted for that source:

```json
{
  "geocode": {
    "hit": 12,
    "miss": 3,
    "ambiguous": 1,
    "implausible": 0,
    "error": 0,
    "cache_hit": 40
  }
}
```

Counters are taken from `TransformOutcome.geocode` after `apply_geocode`, before `prepare_source_geo`. A hit later cleared by source bounds still counts as `hit` here and as `geo_implausible` / unresolved in the existing `geo` block. `cache_hit` increments in addition to the kind counter whenever `from_cache` is true.

## 6. Tests

TDD. Fixture-only. CI never calls GeoAdmin.

Python:

- Unique `address` / `gazetteer` / `swissnames` hit → finite WGS84, then existing `assign_quartier` for a known Zürich fixture point
- Two or more allowed-origin results → `geocode_ambiguous`, null geo, 30-day cache, no second HTTP call inside the window
- Zero results → `geocode_miss`, null geo, 7-day cache; after 7 days the next call hits the fake HTTP again; a later unique hit is stored
- Source `lat`/`lon` present → geocoder not called
- Two LV95-magnitude values (easting ~2.6e6, northing ~1.2e6) are converted with pyproj and stored as WGS84; a payload with one LV95-magnitude number and one WGS84 number is `implausible`, never published as WGS84
- Unique hit outside the Switzerland envelope → `geocode_implausible`
- HTTP failure → `geocode_error`, not cached, next run retries
- Ressourcen, Organisationen, empty `adresse` → no lookup
- Two unchanged fixture runs are byte-identical (cache hit)
- `geo:` source: successful geocode still passes bounds; geocode miss does not also emit `geo_missing`; `prepare_source_geo` is still called and would emit `geo_missing` internally, but `transform_record` drops it
- `manuell_bearbeitet: true` existing document → runner loads that JSON once before `transform_record`, passes `geocoder=None`, and reuses the same object for `_carry_follow_fields` when follow is skipped; the file is not read a second time
- Runner report includes the `geocode` counters above
- Shared core contains no `instance-zuerich` or `gz-zh-standorte` branch

TypeScript/map: no new tests. Existing map fallback tests remain the check that stored coords become pins.

Live GeoAdmin is not a CI gate. After merge, a supervised `instance-zuerich` run may spot-check Quartierverein `LOCATION` strings on the map.

## 7. Live acceptance (not CI)

After green focused tests:

1. Supervised `chreisplus run --instance instance-zuerich --force` (operator watches HTTP)
2. Source report `geocode` counters for at least one ICS source with `adresse: location`
3. Spot-check several pins against the public geo.admin.ch map / known addresses
4. Confirm GZ and Open Data pins are unchanged (source coordinates, geocoder not called)
5. Do not stage `instance-zuerich/data`, `state/cache/`, or unrelated files
6. Compare Aktivität map pins before vs after, watching for coarse gazetteer/swissnames centroids winning over a joined Treffpunkt

## 8. Global constraints

- Shared core must not import or hardcode `instance-zuerich` or source IDs
- Runtime HTTP must use `http.yml` policy via `get`
- Tests and CI must be fixture-only
- Join matching and crawl enrichments are unchanged
- Canonical Aktivitäten are not denormalized from Treffpunkt geo
- Do not stage or commit `.superpowers/`, `graphify-out/`, test results, generated instance data/state, caches, or unrelated handovers

## 9. Acceptance criteria

1. A Treffpunkt or Aktivität with `adresse` and no coordinates gets WGS84 from a unique allowed-origin GeoAdmin result.
2. A record with source coordinates is never sent to GeoAdmin.
3. Zero, several, implausible, or HTTP-failed lookups leave `lat`/`lon` null, warn with a distinct kind, and still write siblings.
4. `geocode_miss` is not retried for 7 days; `ambiguous` / `implausible` not for 30 days; hits until the address changes; errors every run.
5. Two unchanged fixture runs are byte-identical and the second performs no fake-HTTP get for cached addresses.
6. LV95 values are never stored as WGS84.
7. `assign_quartier` still computes quartier/kreis from the stored point.
8. `prepare_source_geo` / `geo.required` / map fallback contracts stay intact. `transform_record` drops `geo_missing` when a `geocode_*` issue is already present; `prepare_source_geo` itself is not changed.
9. A `manuell_bearbeitet: true` stored document is loaded once before `transform_record` and is not geocoded; that same object is reused for `_carry_follow_fields`.
10. CI has no network; cache and generated instance data are not committed.
