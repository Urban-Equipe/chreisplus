# Punto de Encuentro — manuell Treffpunkt + Crawl-Agenda

**Datum:** 2026-09-23  
**Status:** draft for review  
**Vokabular:** Aktivität und Treffpunkt.  
**Depends on:** [2026-08-29-crawl-adapter-design.md](./2026-08-29-crawl-adapter-design.md), [2026-09-17-gz-zh-follow-images-design.md](./2026-09-17-gz-zh-follow-images-design.md) (`http_images`), [2026-09-08-gz-geokodierung-geo-fallback-design.md](./2026-09-08-gz-geokodierung-geo-fallback-design.md) (`geo.required`).

This slice connects [Punto de Encuentro](https://puntodeencuentro.ch/) as live `instance-zuerich` sources and implements the stubbed `adapter: manuell`. The agenda at `https://puntodeencuentro.ch/agenda.php` is server-rendered PHP: no Event ICS, no JSON-LD, no REST list. Event cards are `div`s with numeric ids, a datetime in `p > b` (`23.09.2026 19:00`), prose plus an optional `img` under `uploads/`, and a «Copiar enlace» control inside the `h3`.

Where this spec and older Block-1 text disagree on `adapter: manuell` (stub vs implement), this spec wins. Field names and types stay with the Feldreferenz / canonical JSON Schema. `core/src/chreisplus/` stays free of Zürich marketing copy. Do not recreate licence files. Do not touch `core/web/`.

---

## 1. Goal

After this slice:

1. `adapter: manuell` returns inline `records` from the Quelle YAML. No HTTP. No `file:` payload.
2. `instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml` publishes one Treffpunkt at Josefstrasse 102, 8005 Zürich with stable id `tp_punto-de-encuentro`.
3. `instance-zuerich/quellen/punto-de-encuentro.yml` crawls the agenda as Aktivitäten, each with `treffpunkt_id: tp_punto-de-encuentro`, start from the card datetime, description from listing HTML, optional title image via `http_images`, and `weblokalisierung` `https://puntodeencuentro.ch/agenda.php#{id}`.
4. Listing crawl may `exclude` nodes (the Copiar-`input`) so titles do not contain «Copiar enlace».
5. CI uses a frozen HTML fixture. Live `puntodeencuentro.ch` is not fetched in tests.
6. Tests that today use `adapter: manuell` as an intentional crash switch to a broken REST `file:` URL.

Success = acceptance tests in §9.

## 2. Non-goals

- Playwright, LLM extraction, hosted crawlers
- TinyURL (`https://tinyurl.com/pcezh#…`) as canonical link
- A PHP-specific Python parser
- Kategorie-Heuristik from titles (concert vs reading club); default is `treffen`
- Organisation entity
- Treffpunkt image in this slice (no usable file yet)
- `frequenz: manuell` on the Punto Treffpunkt (that frequenz never runs without `--force`, even on first import)
- Adding a manuell Quelle to `core/beispiel-stadt` (would rewrite e2e goldens)
- Astro / `core/web/`
- Changing `http_images` beyond wiring it on the agenda Quelle

---

## 3. Architecture

| Unit | Does | Used via | Depends on |
|------|------|----------|------------|
| `adapters/manuell.py` | Return `deepcopy` of `source.records` | registry | register models |
| `quelle.json` + loader | `records` required iff `adapter == manuell`; listing `exclude` allowed iff `adapter == crawl` | `load_quelle_file` | existing validate |
| Crawl listing `exclude` | Per item node, decompose matching descendants, then run selectors | `adapters/crawl.py` | selectolax, same CSS rules as follow `exclude` |
| `punto-de-encuentro-treffpunkt.yml` | One hand-written Treffpunkt record | runner | manuell, geocoder, `geo.required` |
| `punto-de-encuentro.yml` | Agenda cards | runner | crawl, `karte_datum` termine path, `http_images` |
| `core/fixtures/punto-de-encuentro-agenda.html` | Frozen listing | CI `file:` fetch | — |

```
manuell YAML records
  → deepcopy → map_record → geocode (Treffpunkt) → upsert

GET agenda.php (live) or file: fixture (CI)
  → item_selector → exclude input → selectors
  → karte_datum → apply_termine
  → http_images from image URL
  → map_record (treffpunkt_id const) → upsert
```

`frequenz: manuell` in the register still means «never due» (`is_due` stays false even when `last_success` is missing). That is unchanged. The Treffpunkt uses `adapter: manuell` and `frequenz: monatlich` so nightly/monthly runs geocode and keep the document. Operators who edit `records` see the change on the next due run or `--force`.

### 3.1 Manuell adapter

`fetch(source, fixtures_dir, http=None) -> list[dict]`:

- Ignore `fixtures_dir` and `http`.
- Return `copy.deepcopy(list(source.records))`.
- Do not mutate the tuples/dicts stored on `Source`.
- Do not raise `NotImplementedError`.

`url` remains a required Quelle field and is the public page for `source_url` / the register. The adapter does not GET it. Using `file:` as `url` on a manuell Quelle is allowed by schema and still not loaded.

Empty `records` is a **load** failure (`minItems: 1`), not an adapter empty-payload run.

### 3.2 Listing `exclude`

Today `exclude` exists only under `follow`. This slice adds an optional top-level `exclude` on crawl sources: an array of CSS selectors, `minLength: 1` per item.

In `_extract_page`, for each matched item node, apply the same decompose loop as `_apply_exclude`, scoped to that node (not the whole document). Then extract fields. Invalid CSS raises `ValueError` and fails the source before upsert, same as an invalid `item_selector`.

Follow `exclude` is unchanged and still applies only to detail HTML.

Non-crawl adapters must not set top-level `exclude`.

### 3.3 Why not crawl the homepage for the Treffpunkt

`adapter: manuell` was the remaining stub for operator-authored records. The homepage has no stable single card that is cleaner than one YAML object. Implementing manuell unblocks Punto and every later one-off Treffpunkt.

---

## 4. Register contract

### 4.1 `quelle.json`

Add `records`:

- type array, `minItems: 1`
- items: objects (`additionalProperties: true` so raw keys stay source-specific)

`allOf` (alongside crawl and graphql):

- if `adapter` is `manuell` → `records` required
- else → `records: false`

Crawl branch: allow optional `exclude` (same shape as `follow.exclude`). Else branch already forbids crawl fields; add `"exclude": false` there.

`Source` dataclass:

- `records: tuple[dict[str, Any], ...] = ()`
- `exclude: tuple[str, ...] = ()`

Loader copies `records` as a tuple of dicts and `exclude` as a tuple of strings.

### 4.2 Treffpunkt YAML

File: `instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml`

```yaml
id: punto-de-encuentro-treffpunkt
name: Punto de Encuentro
organisation:
  name: Punto de Encuentro
  website: https://puntodeencuentro.ch
  adresse: Josefstrasse 102, 8005 Zürich
adapter: manuell
url: https://puntodeencuentro.ch/
frequenz: monatlich
entitaet: treffpunkt
external_id: id
records:
  - id: punto
    titel: Punto de Encuentro
    adresse: Josefstrasse 102, 8005 Zürich
    website: https://puntodeencuentro.ch/
mapping:
  titel: titel
  adresse: adresse
  weblokalisierung: website
  slug:
    const: punto-de-encuentro
defaults:
  kategorien: [treffen]
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
lizenz: urheberrecht-vorbehalten
bildrechte: keine
aktiv: true
```

`assign_id_and_slug` with mapping slug `punto-de-encuentro` yields id **`tp_punto-de-encuentro`**. That string is the Tätigkeiten-Quelle's `treffpunkt_id` const. Do not hash-suffix this Treffpunkt.

No `media` block. No image key on the record.

### 4.3 Aktivitäten YAML

File: `instance-zuerich/quellen/punto-de-encuentro.yml`

Recon (2026-09-23): each public event is a `div` with a numeric `id` and inline `style` containing `border: 1px solid`. The «Copiar enlace» control is `<input type="button">` inside `h3`. Datetime is the first `p > b`. Body copy and optional flyer live in a following `p` (often with `<br>` and `<img>`).

```yaml
id: punto-de-encuentro
name: Agenda Punto de Encuentro
organisation:
  name: Punto de Encuentro
  website: https://puntodeencuentro.ch
  adresse: Josefstrasse 102, 8005 Zürich
adapter: crawl
url: https://puntodeencuentro.ch/agenda.php
frequenz: taeglich
entitaet: aktivitaet
external_id: id
item_selector: 'div[id][style*="border: 1px solid"]'
exclude:
  - input
selectors:
  id: "::attr(id)"
  title: h3
  karte_datum: p b
  detail: "p:nth-of-type(2)::html"
  image: img::attr(src)
mapping:
  titel: title
  beschreibung:
    path: detail
    transform: html_text
  weblokalisierung:
    join:
      - const: "https://puntodeencuentro.ch/agenda.php#"
      - id
    separator: ""
  treffpunkt_id:
    const: tp_punto-de-encuentro
  bilder:
    path: _media.bilder
defaults:
  kategorien: [treffen]
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 50
    max_total_bytes: 20971520
lizenz: urheberrecht-vorbehalten
bildrechte: urheberrecht-vorbehalten
aktiv: true
```

`src` is already url-joined by the crawl adapter, so `uploads/….jpeg` becomes `https://puntodeencuentro.ch/uploads/….jpeg` on live fetches and a `file:`-based absolute URL on fixtures when the listing URL is `file:`.

`karte_datum` is a raw selector key. `transform_record` already calls `apply_termine` when that key is present; `%d.%m.%Y %H:%M` is an existing fallback format. Do not add a Punto-specific parser.

If the live markup forces a selector tweak (nth-of-type vs a class), keep the field names in this table and change only the CSS in YAML. Tests assert field names and sample values, not that every CSS string is eternal.

### 4.4 Fixture

`core/fixtures/punto-de-encuentro-agenda.html` is a saved listing fragment (or full page) with:

- at least two event cards matching `item_selector`
- numeric ids
- one `h3` that still contains the Copiar `input` in the raw HTML (exclude must strip it)
- at least one `img` with relative `src`
- `p > b` datetimes in `DD.MM.YYYY HH:MM`

---

## 5. Images now and later

**Agenda.** First `img` per card, `http_images` limit 1, `bild_herkunft: quelle`. Missing image: best-effort; the Aktivität stays valid without `bilder`. Image GET failures warn and do not fail the source (existing media contract).

**Treffpunkt.** Out of scope. When an image exists, add an `image` (or equivalent) key on the single manuell record and a `media: http_images` block on `punto-de-encuentro-treffpunkt.yml`, set `bildrechte` to `urheberrecht-vorbehalten`, and map `bilder: {path: _media.bilder}`. No adapter change.

---

## 6. Error handling

| Case | Behaviour |
|------|-----------|
| Manuell YAML missing `records` or `records: []` | `validate_quelle` / `load_quelle_file` fails; runner never starts that file |
| `records` on `ics` / `crawl` / others | schema error |
| Transform error on the one Treffpunkt | existing per-record skip/fail |
| Geocode of Josefstrasse 102 yields no in-bounds point | `geo.required` fails the Treffpunkt source before upsert |
| Invalid listing `exclude` CSS | `ValueError`, source `failed`, no upsert, existing files kept |
| Zero agenda cards | existing empty-crawl / zero-records runner path; do not delete prior Aktivitäten |
| Agenda HTTP failure | existing adapter exception → `source_failed` alert, files kept |
| Event without `img` | no `bilder`; record otherwise ok |
| «Copiar enlace» still in titles | test failure; fix exclude/selectors |

`frequenz: manuell` is **not** used on these two Punto files. Tests that documented «manuell adapter always crashes» must not keep that assumption.

---

## 7. Test rewrites (crash stand-in)

Replace YAML that set `adapter: manuell` without `records` with a REST Quelle whose `url` is `file:` pointing at a **missing** payload (load succeeds, `fetch` raises). Keep the same exit codes, `source_failed` alerts, and «existing data bytes unchanged» assertions.

Files that must move off the stub:

- `core/tests/adapters/test_stubs.py` — delete `test_manuell_stub` or move leftovers if any other stub remains
- `core/tests/test_runner.py` — `test_manuell_source_failed_with_alert`, `test_partial_failure_exit_0`, `test_adapter_error_leaves_files_and_skips_source_runs`
- `core/tests/test_cli.py` — `test_cli_all_due_failed_exit_1`
- `core/tests/test_e2e_beispiel_stadt.py` — `test_manuell_adapter_keeps_existing_files_and_alerts`

Rename tests that said «manuell» meaning «broken adapter» so they say REST/missing file. Leave `manuell_bearbeitet` tests untouched.

---

## 8. New tests

**Manuell unit** (`core/tests/adapters/test_manuell.py`):

- `fetch` returns the records
- mutating the returned list/dicts does not change `source.records`
- `http` / `fixtures_dir` unused (no GET)

**Register** (`core/tests/register/test_loader.py` or adjacent):

- manuell Quelle with `records` loads `source.records`
- omitting `records` on manuell fails validate
- `records` on an ICS Quelle fails validate
- crawl `exclude: [input]` loads as `("input",)`; `exclude` on ICS fails validate

**Crawl exclude** (`core/tests/adapters/test_crawl.py`):

- item HTML with `<h3>Title <input value="Copiar enlace"></h3>` plus `exclude: ["input"]` yields title `Title` (no Copiar string)

**Zürich load + fixture** (`core/tests/test_zuerich_punto_quellen_load.py`):

- both YAML files load (`adapter`, `entitaet`, `geo.required`, `media` type, slug const, treffpunkt_id const)
- `fetch` with `url` replaced by `file:punto-de-encuentro-agenda.html` returns ≥2 rows
- every row has numeric `id`, non-empty `title` without `Copiar`, `karte_datum` matching `\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}`
- at least one row has `image` whose URL contains `uploads/`
- `detail` is non-empty HTML or text for at least one row

No live network. No `beispiel-stadt` Quelle.

---

## 9. Acceptance

1. `uv run --project core pytest core/tests/adapters/test_manuell.py core/tests/adapters/test_crawl.py core/tests/adapters/test_stubs.py core/tests/register/test_loader.py core/tests/test_zuerich_punto_quellen_load.py core/tests/test_cli.py core/tests/test_runner.py core/tests/test_e2e_beispiel_stadt.py` passes.
2. `load_register(instance-zuerich)` accepts both new YAML files.
3. Fixture crawl does not emit «Copiar enlace» in titles.
4. Treffpunkt mapping slug is `punto-de-encuentro` (canonical id `tp_punto-de-encuentro`).
5. No new full-instance e2e and no live fetch of `puntodeencuentro.ch`. Idempotence stays covered by existing runner tests plus the load+fetch tests in §8.

---

## 10. Follow-up (not this slice)

Treffpunkt flyer/logo: add image URL on the manuell record and `http_images` on `punto-de-encuentro-treffpunkt.yml` once the file exists.

---

## 11. Implementation notes

- Registry already maps `"manuell": manuell.fetch`; only the function body and tests change.
- Do not implement manuell as «REST over `url`». That is `adapter: rest`.
- Join mapping for `weblokalisierung` uses `separator: ""` so the fragment id is concatenated, not spaced.
- Implementation branch when coding starts: `feat/punto-de-encuentro` from `main`, not this spec's current checkout if it is another feature branch.
