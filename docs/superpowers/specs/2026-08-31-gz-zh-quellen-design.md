# chreisplus — GZ Zürich Quellen (gemeinsamer Crawl)

Date: 2026-08-31  
Status: draft for review  
Depends on: `docs/superpowers/specs/2026-08-29-crawl-adapter-design.md` (HTTP crawl + selectors)  
Authoritative vocabulary: **Aktivität** and **Treffpunkt** only (do not use Veranstaltung/Angebot in product language, code comments, or docs for this slice).

This document specifies connecting the Zürcher Gemeinschaftszentren (`gz-zh.ch`) as live `instance-zuerich` sources on top of the existing crawl adapter. One shared listing covers all 17 GZs. Phase 1 is listing cards only; detail-page enrichment (`beschreibung`, `data-id`) is an explicit follow-up.

Where this spec and the crawl-adapter design disagree on *meaning*, this spec wins for GZ behaviour. Where they disagree on *field names or types*, the Feldreferenz / canonical JSON Schema win. Do not recreate licence files. Do not touch `core/web/` in the crawl/transform slice; the ICS `RRULE` guard is specified in `docs/superpowers/specs/2026-08-31-wiederholung-ics-vertrag-design.md`.

---

## 0. Why this is built

The 17 GZs share one WordPress Multisite. There is no Event ICS, Event REST API, Event CPT, or `schema.org/Event` JSON-LD. Programme entries are server-rendered HTML cards. The crawl adapter was built for this pattern; until now `instance-zuerich` only had ICS Quartierverein sources.

Recon (2026-08-31):

- City-wide listing on `https://gz-zh.ch/` uses the same `article.grid-item` cards as each `/gz-<name>/programm/`.
- Initial HTML embeds ~24 cards; further items load via WordPress AJAX `admin-ajax.php` action `more_post_ajax`.
- With `params[qty]=2000` and `params[type]=angebote`, one POST returns all current items (~1084) in `content` HTML.
- Per-GZ `/programm/` pages have the same AJAX ceiling — 17 sources would not avoid the AJAX problem and would be more work.

Decision: **one shared Aktivität source** plus **one Treffpunkt source** for `/standorte/`.

---

## 1. Goal

After this slice:

1. `instance-zuerich/quellen/gz-zh.yml` fetches all GZ Aktivitäten from the city-wide listing (via crawl + WP-AJAX recipe).
2. `instance-zuerich/quellen/gz-zh-standorte.yml` fetches the 17 GZ Treffpunkte from `/standorte/`.
3. Each Aktivität links to a Treffpunkt via stable `treffpunkt_id` derived from the GZ URL slug.
4. Rhythm heuristic fills either `start`/`ende` (single occurrence) or `wiederholung` (≥2 occurrences), so recurring programme items stay one Aktivität.
5. GZ Sparten map into instance categories via `kategorien_mapping` (implemented in transform — today the field is loaded but unused).
6. CI uses frozen fixtures; two consecutive `--force` runs over unchanged fixtures leave `data/` byte-identical for these sources.
7. Branch work happens on `feat/gz-zh-quelle` from `main` (crawl adapter already present).

Success = acceptance tests in §9.

## 2. Non-goals (this slice)

- Detail pages (`/…/angebote/<slug>/`), `beschreibung`, `data-id`
- Playwright, LLM extraction, hosted crawlers
- Seventeen per-GZ Aktivität YAMLs
- Changing Astro / `core/web/` except the ICS `RRULE` guard in `docs/superpowers/specs/2026-08-31-wiederholung-ics-vertrag-design.md`
- Image download
- Soft-failing to the first 24 SSR cards when AJAX fails
- Implementing `adapter: manuell`
- Deleting or merging `feat/block-2.4-listenansicht` (operator cleanup; out of scope)

---

## 3. Architecture

| Unit | Does | Used via | Depends on |
|------|------|----------|------------|
| Crawl `wordpress_ajax` (new pagination kind) | GET listing → read `ajax_posts` nonce → POST `more_post_ajax` → parse `content` HTML | `adapters/crawl.py` | `http.py`, selectolax |
| Crawl selectors | Unchanged item/field extraction | existing | selectolax |
| `transform/termine.py` (new) | Parse popover date table → `start`/`ende` or `wiederholung` | normalize/pipeline | stdlib |
| `transform/gz_slug.py` or small helpers | Extract `/gz-<slug>/` → stable treffpunkt id | pipeline | stdlib |
| `kategorien_mapping` application | Map raw Sparte → instance keys | `transform/pipeline.py` | register |
| `gz-zh.yml` | Aktivität source | runner | crawl |
| `gz-zh-standorte.yml` | Treffpunkt source | runner | crawl |
| Fixtures | Offline HTML (+ optional AJAX JSON fragment) | CI / `file:` | `core/fixtures/` |

`core/src/chreisplus/` stays free of Zürich marketing copy beyond generic helper names. GZ-specific CSS selectors and mappings live in YAML. Shared helpers (termine parse, slug extract) are generic enough for similar HTML tables elsewhere.

### 3.1 Data flow (Aktivität)

```
GET https://gz-zh.ch/
  → extract ajax_posts {ajax_url, nonce}
  → POST more_post_ajax {action, nonce, params: {page:1, qty:≥found, type:angebote, source:default, …}}
  → require status 200 and complete coverage (see §7)
  → selectolax on content HTML
  → raw dicts (link, title, location, sparten, termine_html, …)
  → map_record + kategorien_mapping + termin heuristic + treffpunkt_id
  → validate → store under data/aktivitaeten/gz-zh/
```

### 3.2 Data flow (Treffpunkt)

```
GET https://gz-zh.ch/standorte/   # SSR; verify during implementation
  → item_selector + selectors (name, url/slug, address if present)
  → map → stable slug `gz-<name>` → id `tp_gz-<name>`
  → store under data/treffpunkte/gz-zh-standorte/
```

If `/standorte/` turns out to be AJAX-gated the same way, reuse `wordpress_ajax` with the appropriate `type`/`source` params discovered in recon — do not invent a second pagination mechanism.

### 3.3 Organisation

Both YAMLs use the same organisation block:

```yaml
organisation:
  name: Zürcher Gemeinschaftszentren
  website: https://gz-zh.ch
```

The runner already writes one organisation file per source id. This slice **keeps that behaviour**: `organisationen/gz-zh.json` and `organisationen/gz-zh-standorte.json` may both exist with identical name/website. No merge special-case. (A later cleanup can dedupe display; out of scope.)

---

## 4. Register schema changes

`pagination` currently allows only `rel: next` XOR `url_template`. Add a third exclusive variant:

```yaml
pagination:
  wordpress_ajax:
    action: more_post_ajax          # constant for GZ; required string
    type: angebote                  # params[type]
    source: default                 # params[source], default "default"
    qty: 2000                       # params[qty]; must be ≥ found or paginate
```

JSON Schema: `pagination` `oneOf` gains a third object:

- `additionalProperties: false`
- `required: ["wordpress_ajax"]`
- `wordpress_ajax` object with `required: ["action", "type"]`, optional `source` (default `"default"`), optional `qty` (integer ≥ 1, default `2000`), no other keys.

When `wordpress_ajax` is set:

1. Fetch `source.url` once (GET) only to obtain nonce + `ajax_url` from `var ajax_posts = {…}` (or equivalent JSON in page).
2. Do **not** extract items from that first GET body for the result set (avoids mixing 24 SSR cards with AJAX completeness rules).
3. POST to `ajax_url` with form fields `action`, `nonce`, and `params[…]` as used by the site.
4. Parse JSON; on `status !== 200`, raise.
5. If `found` > returned item count and `num_all_pages > 1`, either increase effective qty and retry once, or walk `page=2…` until complete or hit the existing 50-page cap. Silent truncation is forbidden (§7).
6. Run `item_selector` / `selectors` on the HTML string in `content` (concatenate if multiple pages).

`file:` fixtures for this mode: either

- `url: file:gz-zh-listing.json` where the fixture is the AJAX JSON response (adapter detects JSON and uses `content`), **or**
- `url: file:gz-zh-home.html` plus a documented test helper that stubs HTTP POST.

Prefer a **JSON fixture of the AJAX response** for the Aktivität e2e path so CI does not re-implement nonce scraping. A separate tiny HTML fixture may unit-test nonce extraction.

Standorte source uses normal crawl (`pagination` omitted) unless recon forces otherwise.

---

## 5. Field extraction and transform

### 5.1 Aktivität raw selectors (YAML)

Illustrative; exact CSS locked against the fixture during implementation:

| Raw key | Selector intent |
|---------|-----------------|
| `url` | `::attr` from `data-link` on the article (or equivalent) |
| `titel` | `.entry-title` text; strip nested `.sr-only` / trailing “, GZ …” during normalize if the selector cannot exclude it |
| `location` | `.location` |
| `sparten` | `.cat-title` (may be comma-separated) |
| `termine_html` | `[data-content]` / “Alle Daten anzeigen” popover attribute |
| `nextdate` / `nextdate2` | `data-nextdate` / `data-nextdate2` if present (often empty on AJAX HTML) |
| `karte_datum` | `.filter-date` listing text (single next occurrence when the popover is absent); see `docs/superpowers/specs/2026-08-31-gz-karte-datum-fallback-design.md` |

`external_id`: raw `url` (absolute detail URL under `/…/angebote/…` on gz-zh.ch). Upsert key `gz-zh:<url>`.

`mapping` fills `titel`, `weblokalisierung` ← `url`, and leaves time fields to the termin helper (not pure dotted-path mapping).

### 5.2 Termin / Rhythmus heuristic

Input: parsed rows from `termine_html` table (Wochentag, Datum `DD.MM.YYYY`, Uhrzeit `HH:MM–HH:MM`), plus optional `nextdate2`/`nextdate`, plus optional `karte_datum` (`.filter-date` text) as last resort.

Rules:

1. **0 parseable rows** and no usable `nextdate2`/`nextdate` → try `karte_datum` (card `.filter-date` text) as a one-off; if that also fails → transform error for that record (counted skip); do not invent dates. Details: `docs/superpowers/specs/2026-08-31-gz-karte-datum-fallback-design.md`.
2. **Exactly 1 row** → set `start` (and `ende` if end time present) as ISO-8601 `Europe/Zurich` datetimes **with offset**; `wiederholung` = null.
3. **≥ 2 rows** → set `wiederholung` (string, German); do **not** set `start`/`ende` (schema `anyOf` is satisfied by `wiederholung` alone). Do not attach the next occurrence as `start` — that would leak series into ICS as one-offs. See `docs/superpowers/specs/2026-08-31-wiederholung-ics-vertrag-design.md`.
4. Compact formula when all rows share the same weekday **and** the same start–end clock times: e.g. `montags 10:15–11:15`. If dates span a clear finite series, append ` · N Termine` (N = row count).
5. Otherwise: short summary, e.g. `mehrere Termine (N)` plus first and last date, without dumping the full table into the canonical field.

Timezone: combine date + clock in `Europe/Zurich` (`zoneinfo`) and serialise with offset (`+01:00` / `+02:00`). Naive wall time is **not** acceptable: the ICS exporter drops datetimes without offset.

### 5.3 Treffpunkt linking

From Aktivität `url` path `/gz-<slug>/…`:

- `gz_slug = "gz-" + <slug>` (examples: `gz-oerlikon`, `gz-hoengg`).
- Set `treffpunkt_id` to `tp_` + `gz_slug` (e.g. `tp_gz-oerlikon`).

Treffpunkt source must assign the **same** id by mapping `slug` (or passing `mapping` slug) to `gz-<slug>` so `assign_id_and_slug` yields `tp_gz-<slug>`.

If the slug is missing or unknown: keep `weblokalisierung`; leave `treffpunkt_id` null; emit a run-report warning; do not fail the whole source.

### 5.4 Kategorien mapping

Implement application of `source.kategorien_mapping` in `transform_pipeline` (currently loaded, unused):

- Read raw Sparte string(s) from the mapped field (e.g. `sparten` copied into a transient or mapped then replaced).
- Split on commas; strip; look up each token in `kategorien_mapping` → list of instance keys.
- Union, stable order, dedupe.
- If nothing matched → `defaults.kategorien` (must be present, e.g. `[treffen]`).
- Validate against `instance-zuerich/kategorien.yml` as today.

Initial mapping table (YAML; adjust only with product sign-off):

| GZ Sparte (examples) | Instance keys |
|----------------------|---------------|
| Bewegung/Tanz | machen |
| Werken/Gestalten | machen |
| Sprachen/Literatur | lernen |
| Wissen/Beratung | lernen |
| Spiel | spielen |
| Treffs/Gruppen | treffen |
| Events | treffen |
| Film, Musik, Theater | machen |
| Tiere/Natur | machen |
| Märkte/Börsen | treffen |
| Ferienangebote | spielen |
| Resilienzwochen | lernen |

Multi-label Sparten on one card → union of mapped keys.

### 5.5 Lizenz

`lizenz: urheberrecht-vorbehalten`  
`bildrechte: keine`  
No `beschreibung` in Phase 1.

### 5.6 Frequenz

`woechentlich` for both sources (listing changes often; daily is unnecessary for Phase 1).

---

## 6. Error handling

| Condition | Behaviour |
|-----------|-----------|
| Missing `ajax_posts` / nonce | Source fails |
| AJAX HTTP or JSON error | Source fails |
| `status != 200` (e.g. 201 not-found for filters) on unfiltered dump | Source fails |
| Incomplete page set / truncation | Source fails (§4) |
| Zero items after successful AJAX | `zero_records` as today (no delete_missing wipe beyond runner rules) |
| Single record termin parse failure | Skip record + error count |
| Unknown GZ slug | Warning; Aktivität kept with `weblokalisierung` |
| robots.txt disallow | Existing HTTP layer |

Do not fall back to the 24 SSR cards on the homepage when AJAX is configured.

---

## 7. Completeness rule

For `wordpress_ajax`, a run is complete only if the number of extracted `item_selector` matches equals `found` from the AJAX JSON (or the sum across pages equals `found`). If the API omits `found`, require `num_all_pages == 1` after the chosen `qty` or explicit multi-page exhaustion.

---

## 8. Files to add or change

| Path | Change |
|------|--------|
| `core/schemas/quelle.json` | Third `pagination` variant |
| `core/src/chreisplus/register/models.py` / loader | Pass through new pagination shape |
| `core/src/chreisplus/adapters/crawl.py` | `wordpress_ajax` fetch path |
| `core/src/chreisplus/adapters/http.py` | POST helper if not already present |
| `core/src/chreisplus/transform/pipeline.py` | Wire kategorien_mapping; call termin + treffpunkt helpers |
| `core/src/chreisplus/transform/termine.py` | New |
| `core/src/chreisplus/transform/treffpunkt_ref.py` | New small slug→id helper (name flexible) |
| `core/fixtures/gz-zh-*.html` / `.json` | Frozen listing + standorte |
| `core/tests/…` | Unit + adapter + e2e |
| `instance-zuerich/quellen/gz-zh.yml` | Aktivität source |
| `instance-zuerich/quellen/gz-zh-standorte.yml` | Treffpunkt source |
| `instance-zuerich/data/…` | Filled by a documented live or fixture run (commit policy: follow existing QV practice — commit generated JSON if other Zürich sources do) |

---

## 9. Acceptance tests

1. **Nonce unit:** HTML snippet with `ajax_posts` → extracts url + nonce.
2. **AJAX crawl unit:** JSON fixture with `content` of N `grid-item` articles → N raw dicts; selectors return url/title/location.
3. **Termin unit:** 1 row → `start`/`ende` with Zurich offset; 3 identical weekday+time → compact `wiederholung` and no `start`; mixed → non-compact `wiederholung`; empty → error path.
4. **Slug unit:** `https://gz-zh.ch/gz-oerlikon/angebote/x/` → `tp_gz-oerlikon`.
5. **Kategorien_mapping unit:** `"Bewegung/Tanz, Sprachen/Literatur"` → `machen`+`lernen`; unknown → defaults.
6. **Register schema:** crawl YAML with `wordpress_ajax` validates; combining with `rel`/`url_template` fails; non-crawl with pagination fails.
7. **Fixture e2e:** `chreisplus run --instance <tmp or beispiel extension>` with both GZ fixtures (or instance-zuerich with `file:` urls in a test harness) produces valid Aktivitäten + Treffpunkte; second `--force` → no `data/` diff for those trees.
8. **No network in CI** for these tests.

Live `https://gz-zh.ch/` run is an operator step after merge (`aktiv: true`, real `https` URLs), not a CI gate.

---

## 10. Follow-ups (named, not this slice)

1. Detail-page enrichment: `beschreibung`, stable `data-id`, optional image rights review.
2. Notion Recon-Prompt / Quellinventar: mark 17 GZs as covered by `gz-zh` + `gz-zh-standorte`.
3. Refine Sparten mapping with practitioners.
4. Treffpunkt geo from standorte detail pages (geocode `adresse` → `lat`/`lon` → Block 1 `quartier`). **Unblocks the Quartier filter (Block 2.5) and map pins (Block 2.6) for GZ entries** once Treffpunkte have stored geo — 2.5 already inherits Treffpunkt `quartier` for Aktivitäten with `treffpunkt_id`; 2.6 `resolveMapPin` step 2 needs finite Treffpunkt `lat`/`lon` for linked Aktivitäten. No filter or map-module change needed once geo is stored. Without coordinates, stored `quartier` stays null on both sides (no `quartier/{slug}` match) **and** GZ Treffpunkte plus ~all linked Aktivitäten have **no pin** on `/de/karte/…` (map ⊆ list: HTML list still full; interactive map looks empty). That empty map is a **known data dependency**, not a 2.6 defect. **Optional follow-up:** Block 1 ingest denormalization copies Treffpunkt geo onto linked Aktivitäten for stored-field consumers (Block 2.2 quartier ICS). See `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md` (Quartier → Treffpunkt geo fallback), `docs/superpowers/specs/2026-09-01-block2.5-filter-design.md` §3.4, and `docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` §4.3 / §10.
5. Remove obsolete `feat/block-2.4-listenansicht` when product confirms.

---

## 11. Terminology

In code, YAML comments, run reports, and docs for this feature:

- **Aktivität** — canonical `aktivitaet` / programme card
- **Treffpunkt** — canonical `treffpunkt` / GZ Standort
- Do not say Veranstaltung or Angebot in user-facing or maintainer-facing text for this slice (URL path `/angebote/` on gz-zh.ch may appear as a raw string only).
