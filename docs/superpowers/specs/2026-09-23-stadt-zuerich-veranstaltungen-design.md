# Stadt Zürich Kalender — REST-Suche als Aktivitäten

**Datum:** 2026-09-23  
**Status:** draft for review  
**Vokabular:** Aktivität und Treffpunkt. «Veranstaltung» ist die Bezeichnung der
Quelle, nicht unser Entitätstyp.  
**Depends on:** [2026-08-28-block1-pipeline-scaffold-design.md](./2026-08-28-block1-pipeline-scaffold-design.md)
(REST-Array), [2026-09-15-mitwirken-graphql-aktivitaeten-design.md](./2026-09-15-mitwirken-graphql-aktivitaeten-design.md)
(`records_path`, `geo.required: false`), [2026-09-17-gz-zh-follow-images-design.md](./2026-09-17-gz-zh-follow-images-design.md)
(`http_images`), [2026-08-31-gz-zh-quellen-design.md](./2026-08-31-gz-zh-quellen-design.md)
(`kategorien_mapping`), [2026-08-31-wiederholung-ics-vertrag-design.md](./2026-08-31-wiederholung-ics-vertrag-design.md),
[2026-09-17-geocoder-design.md](./2026-09-17-geocoder-design.md),
[2026-09-18-entity-dedup-design.md](./2026-09-18-entity-dedup-design.md).

This slice connects the public city calendar at
[stadt-zuerich.ch/de/aktuell/veranstaltungen.html](https://www.stadt-zuerich.ch/de/aktuell/veranstaltungen.html)
as one `instance-zuerich` Aktivität source. The HTML page does not embed the
list; `stzh-search` loads JSON from `GET /stzh/search`. There is no Event ICS,
no JSON-LD, no Open-Data dump for this calendar.

Where this spec and the Block-1 REST text disagree (payload must be a JSON
array), this spec wins for `adapter: rest`. Field names and types stay with
the Feldreferenz / canonical JSON Schema. `core/src/chreisplus/` stays free of
Zürich marketing copy and of Stadt-Rubrik slugs. Do not recreate licence
files. Do not touch `core/web/`.

Live recon (2026-09-23, window today→+3 months): 948 listing rows, 400 unique
event pages, 254 pages that appear in at least one Rubrik filter, 146 pages
only in the unfiltered search. `limit=1000` returns the full window in one
response per query. `offset` works; `page` does not. Listing items have
`heading`, `description`, `image`, `href`, `eventDateStart`, optional
`eventDateEnd`, `eventLocation`. Rubrik is not a result field.

---

## 1. Goal

After this slice:

1. `adapter: rest` reads a JSON **object** when `records_path` is set, sends
   GET query parameters, applies `zeitraum` to date params, runs `variants`,
   and merges rows by event path.
2. `instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml` imports the
   city calendar as Aktivitäten: one file per event page, listing teaser,
   listing image, mapped Rubriken, geocoded `adresse` when present.
3. The fetch window is **run date → +3 months**, declared on the Quelle as
   `zeitraum.bis: P3M` (not only in this spec).
4. Events without a Rubrik still import with `defaults.kategorien: [treffen]`.
5. CI uses frozen JSON fixtures. Live `stadt-zuerich.ch` is not fetched in
   tests. Two consecutive `--force` runs over unchanged fixtures leave `data/`
   byte-identical for this source.
6. Array REST sources (`beispiel-stadt` `orte.yml` / `raeume.yml`) stay valid
   without `records_path`.

Success = acceptance tests in §9.

Implementation branch: `feat/stadt-zuerich-veranstaltungen` from `main`.

---

## 2. Non-goals

- Playwright, LLM extraction, hosted crawlers, Follow of detail pages
- `stzh-eventinfo` (dates outside the 3-month window stay unknown)
- Offset-pagination (`limit` stays 1000; truncation is a source fail)
- A ninth adapter (`json` / `aem_search`)
- Sixteen YAML files (one per Rubrik)
- RRULE generation; series stay German `wiederholung` display text (ICS
  contract unchanged)
- Treffpunkt links, excluding GZ venues, extra dedup rules (existing
  cross-source merge is enough)
- Changing `apply_termine` HTML-table parsing
- `core/web/`, `beispiel-stadt` goldens, live CI against the city site
- Committing generated `instance-zuerich/data/` or `state/`

---

## 3. Architecture

| Unit | Does | Used via | Depends on |
|------|------|----------|------------|
| REST `records_path` | Flatten object payload like GraphQL, from document root | `adapters/rest.py` | shared flatten helper |
| REST `params` + `zeitraum` | Build query string; `heute`/`P3M` from runner `now` | rest | `datetime`, Europe/Zurich |
| REST `variants` | Repeat GET with extra params; `inject` scalar fields | rest | `get_payload` |
| REST `merge` | Group by path, union rubrics, collect `occurrences` | rest | `urllib.parse` |
| `apply_occurrences` | 1 date → `start`/`ende`; ≥2 → display `wiederholung` | pipeline | `termine.TerminResult` |
| Quelle YAML | Calendar contract, mapping, media, geo | runner | register |
| `http_images` | One listing image per Aktivität | runner | existing |
| Geocoder | Pin when `adresse` non-empty | pipeline | existing |

```
params + zeitraum (heute → +3 Monate → q_date / q_dateend)
  → 16 GETs: ungefiltert + 15 q_category
  → results[] je Request; inject.rubrik auf Kategorie-Varianten
  → Guard: meta.error oder meta.total > len(results) → source fail
  → Merge nach Event-Pfad (href ohne Query)
  → mapping / kategorien_mapping / apply_occurrences
  → http_images / geocode / upsert
```

`core/` hardcodes neither `events:category/…` nor «Ausstellung». Those strings
live in YAML.

Default adapter timeout is 30 s. This source sets `adapter_timeout_s: 120`
(16 GETs at 1 req/s). Image GETs stay outside that budget, as for GZ.

---

## 4. REST contract

### 4.1 Register (`quelle.json`)

Keep the crawl `exclude` and manuell `records` `allOf` blocks unchanged.
Split the GraphQL `allOf` so `query` stays GraphQL-only and `records_path` is
legal on GraphQL **and** REST:

- `adapter == graphql` → `query` and `records_path` required.
- `adapter != graphql` → `query` forbidden.
- `adapter` not in `{graphql, rest}` → `records_path` forbidden.
- REST: `records_path` optional (array payloads omit it).

New optional REST-only fields (forbidden on every other adapter):

`params`
: object, `additionalProperties` string or number or boolean. Values are
  sent as query parameters. Empty string is allowed (`q: ""`).

`zeitraum`
: object, `additionalProperties: false`, required `von`, `bis`, `param_von`,
  `param_bis`, `format`.

  - `von`: const `heute` (calendar date of `now` in `Europe/Zurich`).
  - `bis`: const `P3M` (add three calendar months; day clamped to the last
    day of the target month). 23.09.2026 → 23.12.2026, matching the public
    datepicker default.
  - `param_von` / `param_bis`: query keys (`q_date`, `q_dateend`).
  - `format`: strftime pattern (`%d.%m.%Y`).

`variants`
: array, `minItems: 1`. Each item is an object with optional `params`
  (same value types as top-level `params`) and optional `inject` (object of
  string keys to string values). Missing `params` means `{}`.

`merge`
: object, required `key` (string, dotted path into a result row) and
  `occurrences` (`start` and `ende` are dotted paths). Optional
  `strip_query` (boolean, default false). Optional `strip_prefixes`: object
  mapping field name → prefix string.

If `variants` is set, `merge` is required. If `zeitraum` is set, `params` may
be omitted (`{}`). `records_path` is required when `variants` or `merge` is
set (object search APIs). Array REST forbids all four new fields by omitting
them; schema does not require REST sources to use them.

`Source` and the loader store `params: dict[str, str] | None`, `zeitraum:
dict | None`, `variants: tuple[dict, ...] = ()`, `merge: dict | None`. Number
and bool param values are stringified at load (`1000` → `"1000"`).

`core/tests/register/test_loader.py` today forbids `records_path` on every
non-GraphQL adapter. Split that: REST may set `records_path`; `query` stays
illegal on REST.

### 4.2 Fetch

Signature: `fetch(source, fixtures_dir, http=None, now=None) -> list[dict]`.

`registry.fetch` / `fetch_batch` and `runner._fetch_with_timeout` pass the
run `now`. When `zeitraum` is set and `now` is `None`, rest uses
`datetime.now(ZoneInfo("Europe/Zurich"))`. Other adapters ignore `now`.

Steps:

1. Build the shared query map: `params` plus zeitraum keys when configured.
2. If `variants` is empty, one request with that map. Else one request per
   variant: shared map overlaid by `variant.params`.
3. For `http(s):` URLs, GET `url + '?' + urlencode(query)`. For `file:`,
   **do not** append a query string; load `source.url` as today. Variants
   still run (same file unless tests stub `get_payload`). Offline e2e
   removes `variants` / `params` / `zeitraum` and keeps `merge` (§8).
4. Parse JSON.
   - No `records_path`: payload must be a list of dicts (existing REST).
   - With `records_path`: payload must be a dict. `error`/`meta.error` true
     → `ValueError`. Flatten from the document root along `records_path`
     (same list-flattening rules as GraphQL §5.4, without wrapping `data`).
     Non-dict rows dropped.
5. `meta` object with `total` (int) greater than `len(results)` of **this**
   response → `ValueError` (`REST payload is truncated (meta.total)`).
   Missing `meta` is ok (fixtures may omit it).
6. Apply `inject` onto each row of that variant (shallow keys). Do not
   overwrite a key that is already a non-empty string; list-union happens in
   merge.
7. Concatenate all variant row lists, then merge if `merge` is set; else
   return the concatenation.

Empty `results` on every variant is a valid empty fetch (`zero_records`).

### 4.3 Merge

Group key: `get_by_dotted_path(row, merge.key)`. If `strip_query` is true,
keep only `urllib.parse.urlparse(value).path` (the path, no query, no
fragment). Empty key → drop the row with no source fail (same class as a
row missing `external_id` later).

Within a group:

- `occurrences`: every row contributes `{start, ende}` from the configured
  paths. Skip a pair when `start` is missing/blank. Deduplicate by
  `(start, ende)` preserving first-seen order, then sort by `start`.
- `inject` strings named `rubrik`: union unique labels, first-seen order,
  into `rubrik` as a list of strings.
- Other fields: take the value from the row with the earliest
  `occurrences.start` (then first seen). `href` and `image` that are
  relative (`/` or non-absolute) are resolved with `urljoin(public_url,
  value)` when `public_url` is set. Missing `public_url` while any href/image
  is relative → source fail.
- `strip_prefixes`: for each field, `lstrip` the string; if it starts with
  the prefix, remove the prefix and strip again. Empty remainder deletes the
  key (so mapping yields null `adresse`).
- Write `path` = group key (stripped path). This is `external_id`.

Merged records keep listing keys (`heading`, `description`, `image`, `href`,
`eventLocation`, …) plus `path`, `rubrik`, `occurrences`.

---

## 5. Occurrences transform

New `apply_occurrences(occurrences: list[dict]) -> TerminResult` in
`transform/termine.py` (reuse `_WEEKDAYS` values, `_ZURICH`, `_as_zurich`).
Do not change `apply_termine`.

Parse `start` / `ende` with `datetime.fromisoformat` (naive local →
Europe/Zurich; aware → convert to Zurich), same as `_parse_fallback`.

| Count | Result |
|-------|--------|
| 0 | `TerminError("no usable dates")` |
| 1 | `start` / `ende` ISO-8601 with Zurich offset; `wiederholung` null |
| ≥ 2, same weekday and same local start/end clock | `{wochentag} {HH:MM}[–{HH:MM}] · {n} Termine` — no `start`/`ende` |
| ≥ 2, otherwise | `mehrere Termine ({n}) · {dd.mm.YYYY}–{dd.mm.YYYY}` from min/max start date — no `start`/`ende` |

Display times drop seconds. End is omitted from the rhythm string when every
`ende` is null. `wiederholung` must **not** start with `FREQ=` or `RRULE:`
(ICS copies only those).

Pipeline: if `"occurrences" in raw`, call `apply_occurrences` and write
`start` / `ende` / `wiederholung` onto the document **after** `map_record`.
If both `occurrences` and GZ termine keys are present, `occurrences` wins
(this source will not set both). `TerminError` → `TransformError` on
`start`/`wiederholung`, record skipped, source otherwise ok.

Mapping does **not** set `start` from `eventDateStart`; that would fight the
collapse.

---

## 6. Stadt-Zürich-Quelle

File: `instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml`

```yaml
id: stadt-zuerich-veranstaltungen
name: Veranstaltungen der Stadt Zürich
organisation:
  name: Stadt Zürich
  website: https://www.stadt-zuerich.ch
adapter: rest
url: https://www.stadt-zuerich.ch/stzh/search
public_url: https://www.stadt-zuerich.ch/de/aktuell/veranstaltungen.html
frequenz: taeglich
adapter_timeout_s: 120
entitaet: aktivitaet
external_id: path
records_path: results
params:
  lang: de
  compResource: /content/web/de/aktuell/veranstaltungen/jcr:content/mainparsys/search
  limit: 1000
  q: ""
zeitraum:
  von: heute
  bis: P3M
  param_von: q_date
  param_bis: q_dateend
  format: "%d.%m.%Y"
variants:
  - {}
  - params:
      q_category: events:category/ausstellung
    inject:
      rubrik: Ausstellung
  - params:
      q_category: events:category/bildung
    inject:
      rubrik: Bildung
  - params:
      q_category: events:category/fest
    inject:
      rubrik: Fest
  - params:
      q_category: events:category/fuehrung
    inject:
      rubrik: Führung & Besichtigung
  - params:
      q_category: events:category/info
    inject:
      rubrik: Infoveranstaltung
  - params:
      q_category: events:category/kulinarik
    inject:
      rubrik: Kulinarik
  - params:
      q_category: events:category/kunst
    inject:
      rubrik: Kunst
  - params:
      q_category: events:category/kurs
    inject:
      rubrik: Kurs
  - params:
      q_category: events:category/lesung
    inject:
      rubrik: Lesung
  - params:
      q_category: events:category/markt
    inject:
      rubrik: Markt
  - params:
      q_category: events:category/musik
    inject:
      rubrik: Musik
  - params:
      q_category: events:category/sport
    inject:
      rubrik: Sport
  - params:
      q_category: events:category/tagung
    inject:
      rubrik: Tagung
  - params:
      q_category: events:category/tanz-theater
    inject:
      rubrik: Tanz & Theater
  - params:
      q_category: events:category/verschiedenes
    inject:
      rubrik: Verschiedenes
merge:
  key: href
  strip_query: true
  occurrences:
    start: eventDateStart
    ende: eventDateEnd
  strip_prefixes:
    eventLocation: "(weitere Daten vorhanden)"
mapping:
  titel: heading
  beschreibung: description
  weblokalisierung: href
  adresse: eventLocation
  kategorien: rubrik
  bilder:
    path: _media.bilder
kategorien_mapping:
  Ausstellung: [lernen]
  Bildung: [lernen]
  Fest: [treffen]
  Führung & Besichtigung: [lernen]
  Infoveranstaltung: [lernen]
  Kulinarik: [essen]
  Kunst: [machen]
  Kurs: [lernen]
  Lesung: [lernen]
  Markt: [treffen]
  Musik: [machen]
  Sport: [spielen]
  Tagung: [lernen]
  Tanz & Theater: [machen]
  Verschiedenes: [treffen]
defaults:
  kategorien: [treffen]
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 1000
    max_total_bytes: 209715200
geo:
  required: false
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
lizenz: urheberrecht-vorbehalten
bildrechte: urheberrecht-vorbehalten
aktiv: true
```

`kategorien_mapping` keys are the `inject.rubrik` labels (dropdown text
without the leading «-»), not the `events:category/…` slugs.

`apply_kategorien_mapping` already accepts a list (`rubrik` after merge) and
falls back to `defaults` when the list is empty/missing.

`robots.txt` allows `/stzh/search` (it disallows `suche.html` and
`suchen.html`, not this API).

---

## 7. Errors

Source fail (no upsert for the source):

- JSON not an object when `records_path` is set; not a list when it is not
- `meta.error` / top-level `error` is true
- `meta.total > len(results)` on any variant
- HTTP / robots / timeout on any variant GET
- relative `href`/`image` without `public_url`
- `kategorien_mapping` yields empty and no default (existing rule)
- `zeitraum.bis` other than `P3M` or `von` other than `heute` (this slice
  supports only those consts)

Non-fatal:

- no usable `occurrences` → skip record, warning
- `adresse` null after prefix strip → no geocode, no pin (`geo.required:
  false`)
- missing image, SVG, `data:`, or download error → Aktivität without
  `bilder` (`http_images` as for GZ)
- GZ / other sources overlapping the same real-world event → existing
  cross-source dedup, no extra exclude list

---

## 8. Fixtures and tests

No live fetch of `www.stadt-zuerich.ch` in CI.

**Adapter** (`core/tests/adapters/test_rest.py` plus helpers): keep
`file:treffpunkte.json` array behaviour. Add object fixture
`core/fixtures/stadt-zuerich-search.json` with `results` and `meta.total`
equal to `len(results)`. Cover: `records_path`, zeitraum formatting with
frozen `now`, merge by path, rubrik union, prefix strip, `urljoin` against
`public_url`, truncation `ValueError`. Variant tests stub `get_payload` so
unfiltered vs `q_category` return different JSON (do not load one `file:`
16 times).

**Transform** (`core/tests/transform/test_termine.py` or new
`test_occurrences.py`): one shot with offset; two Wednesday 15:00–16:00 →
rhythm text; mixed dates → `mehrere Termine`; empty list → `TerminError`.

**Register:** `core/tests/test_zuerich_veranstaltungen_quellen_load.py`
loads the live YAML and asserts `id`, `zeitraum["bis"] == "P3M"`, 16
variants, `http_images`, `geo.required is False`, mapping keys, and a
sample of `kategorien_mapping`.

**E2E** (`core/tests/test_e2e_zuerich_veranstaltungen.py`), analogue to
Mitwirken: copy instance, replace
`url: https://www.stadt-zuerich.ch/stzh/search` with
`url: file:stadt-zuerich-veranstaltungen.json`, and **delete `variants`,
`params`, and `zeitraum` only** (keep `records_path` and `merge`). One GET,
then the same merge as production. Fixture `results` are listing-shaped
rows: two rows share a path and `rubrik: Ausstellung` (two weekdays, same
clock); one row has no `rubrik`; one pictured row uses `image: file:…`.
`href` may be relative. Expectations:

- two occurrences on the same path → one Aktivität, German `wiederholung`,
  no `start`
- one occurrence → `start` with Zurich offset
- no `rubrik` → `kategorien: ["treffen"]`
- `Ausstellung` → `["lernen"]`
- pictured event has local `/bilder/`
- second `--force` with the same `now` → empty `data/` diff
- `beispiel-stadt` REST array e2e unchanged

Fixture events use fake headings; do not copy long city marketing text.

---

## 9. Acceptance tests

1. Array REST without `records_path` still returns the fixture list.
2. Object REST with `records_path: results` returns `results` dicts.
3. `zeitraum` with `now=2026-09-23T12:00+02:00` produces `q_date=23.09.2026`
   and `q_dateend=23.12.2026`.
4. Two variants merge three rows (two paths; one path twice) into two
   records; the doubled path has two `occurrences` and both rubrics.
5. `eventLocation` `(weitere Daten vorhanden) Sackzelg 27, 8047 Zürich`
   becomes `Sackzelg 27, 8047 Zürich`; prefix-only becomes absent.
6. Relative `/de/x.html` + `public_url` → absolute HTTPS URL.
7. `meta.total: 3` with one result raises.
8. `apply_occurrences` matches the four rows in §5.
9. YAML load test passes for the file in §6.
10. Offline e2e writes valid Aktivitäten, maps categories, stores one image,
    idempotent `--force`.
11. `uv run --project core pytest` (the packages this slice touches) is
    green without network to `stadt-zuerich.ch`.

---

## 10. Follow-ups (not this slice)

- Offset loop if a window ever exceeds 1000 hits on one query
- Follow detail pages for `stzh-richtext`, `stzh-eventinfo`, `stzh-olmap`
- Daily exhibitions as `FREQ=DAILY` so they appear in ICS
- Narrower Sport/Kunst mapping after seeing live mix
