# chreisplus Block 1 — repository scaffold and schema-first pipeline

Date: 2026-08-28  
Status: draft for review (revised same day after review remarks)  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406)  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)

This document is the implementation spec for the first slice only: repository layout plus a schema-first data pipeline proven against in-repo fixtures. It does not specify the Astro site, PocketBase, notifications, crawl, geocoding APIs, or translation providers.

The GitHub repo `Urban-Equipe/chreisplus` already holds `LICENSE`, `NOTICE`, `DATA-LICENSE.md`, and a license-only `README.md`. Those files are the originals; this spec must not recreate or replace them. `DATA-LICENSE.md` does not yet name the concept’s exclusion of images and original full texts — add that sentence in a later docs commit, not by rewriting the license during scaffold.

Where this spec and the technical concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz wins. Where this spec records a Block 1 narrowing (stub vs implement), this spec wins until Block 1 is accepted.

---

## 1. Goal

A new source of an already-supported adapter type is connected by adding one YAML file. Two consecutive pipeline runs with unchanged sources produce no `git diff` under `data/`. The pipeline never overwrites `manuell_bearbeitet: true`. Invalid records are reported, not published. `core/` never imports `instance-zuerich/`.

Success is the Block 1 acceptance tests in §9, run offline in CI.

## 2. Non-goals (this slice)

- Astro, MapLibre, Pagefind, PocketBase, mail, Magic Links
- Adapters `crawl` and `manuell` (stubs that raise `NotImplementedError`)
- Live geocoding, LibreTranslate, KI classification
- GeoJSON / ICS / JSON-LD export (module stub only, not called by the runner)
- DuckDB / SQLite (not needed; upsert index is a directory scan)
- Daily GitHub Actions cron that commits Zürich data
- Real Zürich sources in `instance-zuerich/quellen/`

## 3. Repository layout

One repository, two trees. Python 3.12, packaged with uv. The Python project is `core/pyproject.toml`; the CLI is `uv run --project core chreisplus`. There is no Python package at the repo root.

```
LICENSE                          # already on origin — Apache 2.0
NOTICE                           # already on origin
DATA-LICENSE.md                  # already on origin — CC BY-SA 4.0
README.md                        # already on origin (license section only)
.gitignore
.github/workflows/ci.yml
docs/superpowers/specs/          # this document lives here
core/
  pyproject.toml
  src/chreisplus/
    cli.py                       # `chreisplus run --instance PATH [--force] [--dry-run]`
    runner.py
    register/                    # YAML load + schema + due check
    adapters/                    # protocol + ics, rss, jsonld, rest; crawl, manuell stubs
    transform/                   # map, normalize, validate; geo/ki/translate interfaces
    geo/                         # point-in-polygon against instance polygons (WGS84)
    store/                       # canonical JSON read/write
    export/                      # stub; not invoked
  schemas/                       # JSON Schema per entity + register
  fixtures/                      # frozen .ics, JSON-LD, REST JSON, RSS XML — never fetched live
  beispiel-stadt/                # fixture instance used in CI
    quellen/
    data/
    state/
    kategorien.yml
    geo/quartiere.geojson        # tiny WGS84 polygons
  tests/
  web/README.md                  # Block 2 placeholder
  pocketbase/README.md           # Block 3 placeholder
instance-zuerich/
  README.md
  quellen/.gitkeep
  data/.gitkeep
  state/.gitkeep
  kategorien.yml                 # essen, machen, lernen, spielen, treffen
  geo/.gitkeep                   # real Stadt Zürich polygons later
```

Hard rule: no module under `core/src/chreisplus/` imports or path-hardcodes `instance-zuerich/`. An instance is a directory passed as `--instance`.

`beispiel-stadt` is the proof that the split holds. Its category IDs are `food`, `make`, `meet` — not the Zürich names — so CI fails if categories are hardcoded.

## 4. Components

Each unit has one job. The runner is the only orchestrator.

| Unit | Does | Used via | Depends on |
|------|------|----------|------------|
| Register | Load `quellen/*.yml`, validate, decide due | `load_register(instance_dir)` | register JSON Schema |
| Adapter protocol | `fetch(source) -> list[dict]` | runner | nothing |
| `ics`, `rss`, `jsonld`, `rest` | Parse fixture or URL into raw records | protocol | stdlib + feedparser/icalendar as needed |
| `crawl`, `manuell` | Raise `NotImplementedError` | protocol | nothing |
| Transform | Map → normalize → validate | `transform(raw, source, instance) -> Canonical \| Error` | schemas, `kategorien.yml`, geo |
| Geo | Point-in-polygon in WGS84 | transform, only when `lat`/`lon` present | shapely |
| Store | Upsert/delete canonical JSON; in-memory index by upsert key; **joined reader** | runner, later Block 2 | serialization rules, `state/last_seen.json` |
| Runner | Loop sources, write report, exit code | CLI | all of the above |

Geocoding, KI, and translation are Python protocols in `transform/` with no production implementation in Block 1. Default geocode: do not call a network; use coordinates already on the record. Default classify: use `defaults.kategorien` from the register; if still missing, validation fails. Default translate: wrap a bare string as `{ "de": "<string>" }`.

## 4a. Entity model (closed)

Four content entities, matching the current technical concept and Feldreferenz — not the older three-entity review:

| Entity | Role | Block 1 |
|--------|------|---------|
| **Treffpunkt** | Place with coordinates; the map unit | schema + fixture |
| **Aktivität** | Happening with time or RRULE | schema + fixture |
| **Ressource** | Something a Treffpunkt provides; inherits place, never own coordinates | schema + fixture (not a stub) |
| **Organisation** | Carrier; not on the map | schema + fixture |

Ressource is a **closed** decision. `ressourcenart` in Block 1 uses the Feldreferenz working values `raeume` · `wissen` · `unterstuetzung`. Refining that list against real examples is content work, not a reason to omit the entity or the schema.

A Ressource without `treffpunkt_id` is invalid. It has no `lat`/`lon`.

## 5. Canonical dataset

One JSON file per entry, not per type. Content lives in `data/`; per-run timestamps live in `state/`.

```
data/treffpunkte/<source>/<id>.json
data/aktivitaeten/<source>/<id>.json
data/ressourcen/<source>/<id>.json
data/organisationen/<source>.json          # one organisation document per source; filename is the source id, not the entity id
state/last_seen.json                       # upsert key -> ISO-8601 datetime (same key as disk lookup)
state/source_runs.json                     # source id -> last successful run datetime (frequenz only)
state/run-report.json                      # gitignored; latest operator report
state/cache/                               # empty in Block 1; reserved
```

### Serialization (mandatory)

Sorted keys, two-space indent, UTF-8 without ASCII escapes (`ensure_ascii=False`), trailing newline. Any other writer is a bug: it would fail the empty-diff acceptance test.

### Upsert key and identity

Lookup is the upsert key `"{source.id}:{raw_external_id}"`, never title. Entity JSON Schema does **not** include `last_seen` (it lives only in `state/`). On first insert, set `id` and `slug` once and never change them.

Organisation is a special case on disk: the file is always `data/organisationen/<source.id>.json`, overwritten in place. Other entity types use `data/<entitaet>/<source.id>/<id>.json`.

- `id` = `{prefix}_{slug}` with prefix `tp` \| `ak` \| `rs` \| `og`
- `slug` comes from the register mapping if present, otherwise `slugify(title) + "-" + first 8 hex chars of sha256(external_id)`
- `first_seen` is written once on insert and never updated
- `last_seen` is **not** stored in the entity file

### Read contract for «Stand»

Persistence and presentation stay split so the empty-diff test works. Block 2 still has to show «Stand: TT.MM.JJJJ» per entry.

The store therefore exposes a **joined reader**: `load_entities(instance_dir) -> list[entity]` where each entity is the JSON file plus `last_seen` from `state/last_seen.json` (and `null` if missing). Block 2 must use this reader (or an equivalent join at site-build time). Reading a raw file from `data/` and treating it as the public record is a bug: `last_seen` would be missing and «Stand» would be blank.

Block 1 ships the reader and a test that a written entity comes back with `last_seen` populated. It does not render the date.

`manuell_bearbeitet: true` → store skips the write and the runner logs `skipped: manuell_bearbeitet`.

### Language-shaped content fields

`titel` and `beschreibung` are objects keyed by locale, at least `de`, from day one:

```json
"titel": { "de": "Offenes Ping-Pong" }
```

The UI locale in the URL (`/de/…`) is Block 2. The data shape is Block 1 so it is not retrofitted.

### Quartier

Computed, never copied from the source. After coordinates exist, point-in-polygon against `instance/geo/quartiere.geojson` (WGS84 / EPSG:4326 only — no silent LV95).

| Case | Result |
|------|--------|
| Point inside a polygon | `quartier` = polygon name, `kreis` = polygon property or `null`, `ausserhalb_perimeter: false` |
| Point in no polygon | `quartier: null`, `kreis: null`, `ausserhalb_perimeter: true` — record is kept |
| No coordinates | `quartier: null`, `kreis: null`, `ausserhalb_perimeter: null` |
| Point on a boundary | first matching polygon in file order (stable) |

**Treffpunkt geo fallback (follow-up, not Block 1).** Today each record gets `quartier` only from its **own** `lat`/`lon`. Block 2.5 already resolves an Aktivität’s or Ressource’s quartier from the linked Treffpunkt’s **stored** `quartier` at filter time (`entityQuartier`); it does not recompute from coordinates.

A later pipeline slice may **denormalize** onto `aktivitaet` / `ressource` when the entity has no own coordinates (`ausserhalb_perimeter: null` and `lat`/`lon` absent) but `treffpunkt_id` resolves to a Treffpunkt that already has stored geo:

| Field | Copy when entity’s own value is null |
|-------|--------------------------------------|
| `quartier`, `kreis`, `ausserhalb_perimeter` | from Treffpunkt |
| `lat`, `lon`, `adresse` | from Treffpunkt (optional; only when entity has none) |

Rules:

1. Never override the entity’s own coordinates or polygon result.
2. Lookup uses the instance store index (`treffpunkt_id` → file on disk); the Treffpunkt source should run before Aktivität/Ressource sources that link to it.
3. Does not geocode free-text `adresse`; the Treffpunkt must already have coordinates (e.g. after GZ standorte geocoding — `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md` follow-up 4).
4. Motivation: Block 2.2 quartier ICS slices match on stored `aktivitaet.quartier` only; ingest copy keeps exports aligned without duplicating inherit logic in every consumer.

Until this follow-up ships, geocoding Treffpunkte alone is enough for Block 2.5 quartier filters; quartier ICS files need either stored `aktivitaet.quartier` or a later export change.

`ausserhalb_perimeter` is required by the concept (do not drop out-of-city points silently). It is not yet in the Feldreferenz; Block 1 schemas include it. A later Feldreferenz edit should add the same name.

### Categories

Opaque string IDs. Allowed values = keys of the instance `kategorien.yml`. Not an enum in Python and not hardcoded in JSON Schema beyond “string in that file’s keys”.

**Cardinality: `kategorien` is always an array, minItems 1, unbounded.** A string is invalid. An empty array is invalid. Several values are allowed and expected (Mehrfachzuweisung: a GZ is `essen` and `machen` and `treffen`). Duplicate IDs in one array are invalid (`uniqueItems: true`). Later filters are OR across selected chips.

Ressource is two layers:

- `ressourcenart`: **exactly one** of `raeume` | `wissen` | `unterstuetzung`
- `kategorien`: **0..n** optional cross-links into the Leitkategorien (e.g. a kitchen → `["essen"]`)

## 6. Source register

One YAML file per source, validated against `core/schemas/quelle.json`. Fields as in the Feldreferenz (`id`, `name`, `organisation`, `adapter`, `url`, `frequenz`, `entitaet`, `external_id`, `mapping`, `kategorien_mapping`, `defaults`, `lizenz`, `bildrechte`, `aktiv`).

`url` for fixture sources is a `file:` path relative to `core/fixtures/`, resolved by the adapter. Production sources later use `https:`.

`mapping` is a dict of canonical field → dotted path in the raw record (`summary`, `dtstart`, `location.address`). Missing path → `null`, then `defaults`.

`external_id` in the register is the dotted path (or ICS property) of the raw id. The store always prefixes `"{source.id}:"` so keys do not collide across sources, even if the raw id already contains a colon.

`frequenz`: `taeglich` due if no successful run or last successful run older than 20 hours; `woechentlich` 6 days; `monatlich` 25 days; `manuell` never due unless `--force`.

**`--force` ignores frequenz.** CI and the empty-diff test must use `--force`. Otherwise the second run in the same job would skip every source and the determinism test would pass vacuously.

**`--dry-run` writes nothing.** No files under `data/` or `state/` are created, updated, or deleted. The runner still fetches, transforms, validates, and emits the full run report (stdout plus a report object in memory / printed JSON) with the same `new` / `changed` / `removed` / `alerts` counts a real run would have produced. This is the protection against a broken selector wiping entries once real sources are live. It is required in Block 1, not deferred: fixtures make it cheap to test, and omitting it would mean the first live run is the first test.

`--dry-run` may be combined with `--force`. If `--dry-run` is set, no writes occur even with `--force`.

## 7. Data flow

Command: `uv run --project core chreisplus run --instance <path> [--force] [--dry-run]`

Per `quellen/*.yml`:

1. Invalid YAML / schema → source `failed`, continue with others.
2. `aktiv: false` → report `skipped: inactive`.
3. Not due and not `--force` → report `skipped: not due`.
4. Adapter error, timeout (30s), or unparseable payload → source `failed`. Existing files stay. `last_seen` for those records is not updated. `source_runs` is not updated.
5. Each raw record: map → normalize (locale wrap, `null` not `""`) → validate JSON Schema.
6. Schema failure → one report line (`external_id`, source, failed fields). Other records of the source still process.
7. Upsert as in §5. New file sets `first_seen`. `manuell_bearbeitet` skips.
8. On **successful** fetch (including zero records): update `state/last_seen.json` for records actually written or skipped-as-manual; update `state/source_runs.json` only if the adapter returned without error.
9. Deletion: only if the adapter returned without error **and** returned a non-empty list. Observed ids = raw records from which `external_id` could be read (including records that later fail schema). Disk ids for this source not in that set → delete file, report `removed`. A record that is present but invalid is **not** deleted. Zero records, adapter error, or unreadable id → **no delete** for that id.

After all sources: write `state/run-report.json` (counts, new/changed/removed, errors, duration, skipped, **alerts**). `--dry-run` prints the same report and does not write it.

Each source in the report has an optional `alerts` array. **Zero records is an alert, not only a log line**, because silent emptying is the main reputational risk:

| Condition | `kind` | `severity` |
|-----------|--------|------------|
| Fetch OK, 0 records, this source never had files | `zero_records` | `warn` |
| Fetch OK, 0 records, this source previously had ≥1 file on disk | `zero_records` | `alert` |
| Adapter error / timeout | `source_failed` | `alert` |

Block 1 does not send mail. Block 3/4 **must** page on `severity: alert` (mail to the named moderator). They must not invent a parallel signal; the run report is the hook. Exit code stays as below so CI is not red on a quiet fixture source.

Exit codes:

- `0` if at least one due source succeeded, or there were no due sources
- `0` on partial failure (some sources failed, some succeeded)
- `1` if every *due* source failed (inactive / not-due do not count as due)

No mail, no Slack. The run report is the operator UI.

## 8. Error handling (summary)

| Event | Disk | Report | Exit |
|-------|------|--------|------|
| Adapter throws / timeout / parse error | unchanged | source `failed` | 1 only if all due sources failed |
| Zero records, fetch OK | unchanged, no deletes | `alerts[]` `zero_records` (`warn` or `alert`, see §7) | 0 |
| Invalid record | that record not written | per-record error | 0 |
| `manuell_bearbeitet` | unchanged | `skipped: manuell_bearbeitet` | 0 |
| Missing required kategorien | record not written | schema error | 0 |

Secrets: none in Block 1. Fixture paths only.

## 9. Testing

No network. Fixtures in `core/fixtures/` are frozen.

**Unit.** Each implemented adapter parses its fixture to a known raw list. Mapper/normalizer produce a known canonical dict. Serializer is byte-stable on a second write. Schema rejects Aktivität without `start` and without `wiederholung`, and without all of `treffpunkt_id` / `organisation_id` / `weblokalisierung`. Schema rejects `kategorien` as a string or as `[]`, accepts two IDs. Schema rejects a Ressource without `treffpunkt_id` or with `lat`/`lon`. Stubs `crawl` and `manuell` raise `NotImplementedError`. Frequenz skip is unit-tested without `--force`. Joined reader returns `last_seen` after a write.

**Contract.** After a run, every `beispiel-stadt/data/**/*.json` matches its entity schema. Every `quellen/*.yml` matches the register schema. Category IDs on records are keys of that instance’s `kategorien.yml`. `beispiel-stadt` contains at least one file in each of `treffpunkte/`, `aktivitaeten/`, `ressourcen/`, `organisationen/`.

**End-to-end (acceptance).**

1. `uv run --project core chreisplus run --instance core/beispiel-stadt --force` writes the expected tree and known report counts (at least one source each of `ics`, `rss`, `jsonld`, `rest`).
2. Second identical `--force` run → empty `git diff` under `data/` (`state/` may change). `first_seen` in entity files must not move.
3. Corrupt one fixture event → that record in the report, siblings still written.
4. Set one file `manuell_bearbeitet: true`, change its fixture → file bytes unchanged.
5. Adapter fixture that raises → existing files kept, source `failed`, report `alerts[]` `source_failed` `severity: alert`.
6. Known WGS84 point inside `beispiel-stadt/geo/quartiere.geojson` gets the expected `quartier`. A point outside gets `ausserhalb_perimeter: true` and is still written.
7. `--dry-run --force` against a fixture that would delete records → report lists those `removed`, `data/` and `state/` bytes unchanged.
8. Source with files on disk whose adapter then returns `[]` → no deletes, report `alerts[]` `zero_records` `severity: alert`.
9. Joined reader on the written tree exposes `last_seen` on every entity.

**CI.** GitHub Actions on pull request and `main`: `uv sync --project core` → pytest → schema check → beispiel-stadt run twice with `--force`. CI does not commit data.

## 10. Licenses and legal scope

Already on `origin/main`; do not regenerate:

- Code: Apache 2.0 (`LICENSE`, `NOTICE`, copyright Urban Equipe 2026).
- Published data exports: CC BY-SA 4.0 (`DATA-LICENSE.md`). Attribution name in that file is currently “Atlas Soziokultur”.
- Follow-up (not Block 1 code): add the concept’s exclusion — this license does not cover images or original full texts of sources — to `DATA-LICENSE.md`.

`instance-zuerich/` will hold Zürich content later; empty in this slice.

## 11. Out of scope reminders (do not build)

Kosten filter UI, Umkreis, Push, Magic Link, Decidim, n8n, user accounts, comments, event registration, cookies, third-party hosted fonts, DuckDB as source of truth, GeoJSON as source of truth, mail on alerts (Block 3/4 consume `severity: alert`).
