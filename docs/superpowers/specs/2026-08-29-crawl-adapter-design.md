# chreisplus — Crawl adapter (HTTP + selectors)

Date: 2026-08-29  
Status: draft for review (revised same day after control remarks)  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Architektur → Datenteil → Entscheid: Quellregister statt Orchestrator* and its *Crawling* subsection  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)  
Recon output this adapter consumes: [Recon Promp](https://app.notion.com/p/38f6f6354c4d80ff8f25db32389e1b71)  
Block 1 (implemented; this slice deliberately reopens the register schema): `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md`  
Handover: `docs/superpowers/handovers/2026-08-29-crawl-adapter.md`

This document is the implementation spec for the crawl adapter **without LLM and without a browser**. A new crawl source is connected by adding one YAML file plus, for CI, a saved HTML fixture. Two consecutive `--force` runs over unchanged fixtures produce no `git diff` under `data/`.

Where this spec and the technical concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz wins. Where Block 1 narrowed a stub vs implement, Block 1 still holds except for `adapter: crawl` and the three register fields named in §4. Where this spec records a narrowing (HTTP-only, selectors-only, no LLM), this spec wins until the slice is accepted.

Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not touch `core/web/`.

---

## 0. Why this is built

The concept defers the crawling tool until the Quellinventar shows how many sources fall through to `crawl` after `ics`, `rss`, `jsonld`, and `rest`.

Akteursmapping ATLAS (2026-08-29): **31** rows tagged `crawl`, **3** `ics`, **4** `manuell`, **389** still untyped. The mapping enum has no `rss` / `jsonld` / `rest`, so `crawl` currently means “not ICS”. The 17 GZs share one WordPress `/programm/` template (server-rendered, CSS cards, no Event API, no Event JSON-LD). That is already in the concept’s “build it” band. Some of the 31 will later move to cheaper adapters after recon; that does not postpone this slice.

Decision: **build HTTP-only crawl now.** Revisit LLM extraction when a source has fields that selectors cannot fill.

---

## 1. Goal

`fetch(source, fixtures_dir, http=None) -> list[dict]` for `adapter: crawl` returns raw records whose keys are the names in that source’s `selectors:` block. Mapping, geocoding, category assignment, dedup, validation, and file writes stay downstream, exactly as for `ics` / `rss` / `jsonld` / `rest`.

A crawl source in `core/beispiel-stadt` extracts from a **saved HTML fixture**, offline, in CI. A second identical `--force` run leaves `data/` byte-identical.

Success is the acceptance tests in §9.

## 2. Non-goals (this slice)

- LLM extraction, item-HTML cache, temperature/structured-output, any LLM provider
- Playwright / browser mode / click-loops / lazy-load scrolling
- Hosted crawlers (Firecrawl, Crawl4AI)
- HTTP response-body cache and conditional GET
- Per-source Python `fetch` modules (documented exception later; not implemented here)
- ~50 % item-count collapse warning (handover §8; needs a previous item count — follow-up)
- Image downloading
- Calling the export module
- Anything in `core/web/` (Blocks 2.x)
- Live `instance-zuerich/` crawl sources
- Changing ICS / RSS / JSON-LD / REST parsing logic beyond routing their `http(s):` fetches through the shared HTTP layer
- `adapter: manuell` remains `NotImplementedError`
- Truncating, summarising, or licence-gating `beschreibung` inside the crawl adapter (presentation cap is 2.3/2.4; see §6.1)
- Updating the Notion Recon-Prompt page (named follow-up, §11)

## 3. Architecture

The runner remains the only orchestrator. Crawl does not import the canonical model, does not write files, and does not call translate or classify.

| Unit | Does | Used via | Depends on |
|------|------|----------|------------|
| `adapters/http.py` | Live GET: User-Agent, timeout, retries, per-host rate limit, `robots.txt` | `read_payload`, crawl pagination | stdlib (`urllib`, `robotparser`) |
| `adapters/files.py` | `file:` from `fixtures_dir`; `http(s):` delegates to `http.py` | every adapter | `http.py` |
| `adapters/crawl.py` | Load listing page(s) → `item_selector` → per-item `selectors` → `list[dict]` | registry | `files.py`, selectolax |
| Register | Optional crawl fields; required when `adapter: crawl` | `load_quelle_file` | `quelle.json` |
| `beispiel-stadt` | One crawl source + HTML fixture | CI e2e | `core/fixtures/programm.html` |

`core/src/chreisplus/` still contains no Zürich-specific strings. Per-source behaviour is YAML only.

### 3.1 Adapter protocol

Block 1’s `fetch(source, fixtures_dir)` gains an optional third argument so HTTP policy is explicit, not a process global:

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict]: ...
```

`registry.fetch` passes `http` through. Every existing adapter accepts it and ignores it except by calling `read_payload(..., http=http)`. `HttpConfig | None` means defaults (§5). The runner loads config once per `run()` from optional `instance/http.yml` and passes the same object to every source.

### 3.2 Data flow (crawl)

1. Validate crawl fields already happened at register load.
2. Fetch the **first page** via `read_payload` (`file:` or `http(s):`). That URL is `source.url`, except when `pagination.url_template` is set — then it is the template with `n=start` (§5.2).
3. Parse HTML with selectolax. Query `item_selector` on the document. Each match, document order, is one item node.
4. For each item, evaluate every `selectors` entry **scoped to that node**. Build a dict keyed by the selector names.
5. If `pagination` is set, fetch later pages and append. Stop when a page yields **zero item nodes**, or raise if the 50-page cap is hit (§7).
6. Return the concatenated list. Empty list is legal (runner already maps that to `zero_records` and does not delete).

---

## 4. Register schema (Block 1 reopening)

`core/schemas/quelle.json` stays `"additionalProperties": false`. Three properties are added. JSON Schema `if` / `then` / `else`:

- When `adapter` is `crawl`: `item_selector` (non-empty string) and `selectors` (object, `minProperties: 1`, every value a non-empty string) are **required**.
- When `adapter` is not `crawl`: `item_selector`, `selectors`, and `pagination` are **forbidden**.

`pagination`, when present, is an object with **exactly one** of:

- `rel` with the constant `"next"`
- `url_template` (non-empty string)

For `url_template` only, optional `start` (integer, default `1`, minimum `1`). No other pagination keys.

`modus` is **not** added (HTTP only).

### 4.1 `Source` dataclass

Add three optional fields with defaults so existing tests keep compiling:

```python
item_selector: str | None = None
selectors: dict[str, str] | None = None
pagination: dict | None = None
```

`load_quelle_file` copies them from YAML (`None` when absent).

### 4.2 YAML dialect (crawl)

```yaml
adapter: crawl
url: file:programm.html
item_selector: article.grid-item
selectors:
  title: h2
  url: a::attr(href)
  start: time::attr(datetime)
pagination:                      # optional; omit = this url only
  rel: next                      # XOR url_template
  # url_template: "{url}?page={n}"
  # start: 1
mapping:
  titel: title                   # unchanged: canonical field → raw key
  source_url: url
  start: start
external_id: url
```

`mapping` is **not** CSS. Transform keeps dotted paths into the raw dict (`titel: title`). CSS lives only under `item_selector` and `selectors`. This avoids `article.card h2` being split on dots.

The Recon-Prompt’s YAML draft must grow the same three fields for crawl sources. That Notion page is outside this repo; updating it is §11, not a file in §8. Until it is updated, operators copy the dialect in this section by hand.

### 4.3 `http.yml` (optional, instance root)

```yaml
user_agent: chreisplus/0.1
timeout_s: 30
rate_limit_seconds: 1
max_retries: 3
```

All keys optional; missing file = defaults in the table in §5. Unknown keys are invalid (strict). Not a quelle file; validate in code against the four keys above (no extra JSON Schema file). Tests may write this file or pass an `HttpConfig` dataclass with the same fields.

---

## 5. Extraction and HTTP

### 5.1 Selectors

New dependency: **selectolax** (CSS, no XPath in this slice).

- `item_selector`: CSS against the **document**. All matches, document order. Zero matches → `[]`.
- Each `selectors` value is evaluated against the **item node**, not the document.
- If the value ends with `::attr(<name>)` (`<name>` = non-empty attribute name, no spaces), take that attribute from the **first** matching element, `strip()` only. If `<name>` is `href` or `src` (case-insensitive), `urllib.parse.urljoin` against the URL of the page that contained the item.
- Otherwise: first matching element, descendant text, strip ends, collapse internal whitespace runs to a single space.
- No match → JSON `null` (Python `None`). Other fields on that item still extract. Downstream `mapping` / `defaults` behave as today.
- Several matches → **first only**.
- Invalid CSS or malformed `::attr` suffix → raise (source fails).

`::attr` is stripped **before** the CSS is handed to selectolax (`a::attr(href)` → query `a`, then attribute `href`).

### 5.2 Pagination

**Omitted:** only `source.url`.

**`rel: next`:** after extracting items, look for `link[rel=next]` then `a[rel=next]` (first href wins). Resolve with `urljoin` against the current page URL. Fetch that URL, repeat. For `file:` listings, a relative href is resolved against `source.url` (so `file:programm.html` + `programm-2.html` → `file:programm-2.html`) and then read via `read_payload`.

**`url_template`:** substitute `{url}` with `source.url` and `{n}` with the page index. The first fetched URL is always the template with `n=start` (default 1); then 2, 3, … Stop when a page’s `item_selector` matches **zero** nodes. `source.url` is only the `{url}` placeholder — it is not fetched on its own.

Example: `source.url = file:programm.html`, `url_template = "{url}?page={n}"`, `start = 1` → first fetch is `file:programm.html?page=1`, not `file:programm.html`.

Hard cap: **50 pages** per source per run (including the first). Hitting the cap **raises** (§7).

Cycles (`rel=next` pointing at an already fetched URL) raise.

### 5.3 Shared HTTP

Implemented in `adapters/http.py`. `files.read_payload` keeps `file:` behaviour and calls `http.get(url, http_config)` for `http://` and `https://`.

| Key | Default | Meaning |
|-----|---------|---------|
| `user_agent` | `chreisplus/0.1` | `User-Agent` header (same string Block 1 tests already assert) |
| `timeout_s` | `30` | socket timeout; matches existing `FETCH_TIMEOUT_S` |
| `rate_limit_seconds` | `1` | minimum delay between **starts** of requests to the same host |
| `max_retries` | `3` | additional attempts after the first, on HTTP **429** and **5xx** only |

`file:` skips robots, rate limit, and retries.

**robots.txt:** before the first live GET to a host in a run, fetch `https://<host>/robots.txt` (or `http://` if the listing URL is http) **without** applying robots to that robots fetch. Parse with `urllib.robotparser`. If the listing path (and later pagination paths) are disallowed for `user_agent`, **raise**. **404 = allow.** An unparsable body = allow (same as `robotparser` with no rules). Any other error fetching robots.txt = raise (same as a failed listing fetch). That includes a timeout: the whole source is `failed`, not “permission unclear”. Cache the parsed robots per host for the rest of the process (one pipeline run).

**Retries:** on 429 / 5xx, wait `rate_limit_seconds` (and honour `Retry-After` seconds when the header is a decimal integer) then retry, up to `max_retries`. Exhaustion raises. 4xx other than 429 is not retried.

**Rate limit:** per host, using `time.monotonic`. Tests assert by monkeypatching sleep or injecting a clock; they must not depend on wall-clock `sleep(1)` in CI.

No byte cache. No `If-None-Match`. Keep using stdlib `urllib`; do not add httpx in this slice.

---

## 6. `beispiel-stadt` proof

Add `core/beispiel-stadt/quellen/programm.yml` (`adapter: crawl`) and `core/fixtures/programm.html`.

The fixture is tiny, generic HTML (not a GZ clone, no Zürich names): two `article.grid-item` cards, each with `h2`, `a href`, `time datetime`. Entity type **aktivitaet**. `defaults.kategorien: [meet]`. `mapping` fills `titel`, `start`, and `weblokalisierung` (from the link) so schema validation passes without coordinates. `external_id` is the raw `url` key.

Category IDs remain `food` / `make` / `meet`. Organisation file for this source is created by the runner as today.

The example crawl source **omits** `pagination` (one fixture page). Pagination is unit-tested, not in the example instance.

### 6.1 `beschreibung` and copyright

This slice’s fixture does **not** map `beschreibung`. That is deliberate: the adapter is proven without pulling programme prose. The crawl adapter still must not special-case the field. If a source YAML later has `selectors.beschreibung` and `mapping.beschreibung`, the **full extracted string** is written into canonical JSON, same as any other mapped field. Crawl does not truncate, summarise, or look at `lizenz`.

What already constrains that text elsewhere:

- **Canonical files** may contain the full string. Two consecutive runs stay byte-identical only if extraction is stable (§5.1 whitespace rules).
- **HTML** (Block 2.3, tightened in 2.4 §3.10): at most the first **160 Unicode grapheme clusters** of `beschreibung.de`, no ellipsis. The cap is **not** gated on `lizenz`. JSON-LD has no `description`.
- **Open exports** (Block 2.2): GeoJSON and ICS omit `beschreibung`. `DATA-LICENSE.md` excludes original full texts.

**Before a live GZ (or any crawl source with editorial HTML) is enabled:** do not add a `beschreibung` selector unless `lizenz` is set to a real Feldreferenz value that matches the source. If it is `unklar` or still only “angefragt”, **omit** `beschreibung` from `selectors` and `mapping`. A clarified `lizenz` is a prerequisite, not a licence to republish: 2.2/2.4 still omit or cap the text. Title, time, and URL are enough to list the Aktivität; the Quelle link is how readers reach the source. Adding the selector later is a YAML change, not an adapter change.

This slice does not implement a KI summary, a Python grapheme cap, or `lizenz` checks in `crawl.py`.

---

## 7. Error handling

Runner behaviour is unchanged: adapter **exception** → source `failed`, disk untouched, `source_failed` alert. Adapter returns **`[]`** → no deletes, `zero_records` (`warn` if the source never had files, `alert` if it did).

| Event | Crawl adapter | Disk |
|--------|----------------|------|
| `robots.txt` disallow | raise | unchanged |
| HTTP error after retries / timeout | raise | unchanged |
| Invalid CSS / malformed `::attr` | raise | unchanged |
| Pagination cap (50) or URL cycle | raise | unchanged |
| `item_selector` matches nothing (including a first `url_template` page) | return `[]` | unchanged (`zero_records`) |
| Field selector misses on one item | that key `None`; siblings continue | as today |
| Register schema miss (`item_selector` absent on crawl, …) | load-time `failed` for that file | that source not fetched |

No new alert `kind` values. Partial pagination must not return a non-empty prefix: that would delete ids on pages not fetched.

---

## 8. Files to add or change

| Path | Change |
|------|--------|
| `core/src/chreisplus/adapters/http.py` | create: `HttpConfig`, `load_http_config`, `get` |
| `core/src/chreisplus/adapters/files.py` | delegate live GET; keep `file:` |
| `core/src/chreisplus/adapters/crawl.py` | implement `fetch` |
| `core/src/chreisplus/adapters/registry.py` | pass `http` through |
| `core/src/chreisplus/adapters/{ics,rss,jsonld,rest,manuell}.py` | accept `http=` and pass to `read_payload` where used |
| `core/src/chreisplus/register/models.py` | three optional fields |
| `core/src/chreisplus/register/loader.py` | copy the three fields |
| `core/src/chreisplus/runner.py` | load `http.yml`, pass `HttpConfig` into `fetch` |
| `core/schemas/quelle.json` | crawl `if`/`then`/`else` + property definitions |
| `core/pyproject.toml` | `selectolax` |
| `core/beispiel-stadt/quellen/programm.yml` | create |
| `core/fixtures/programm.html` | create |
| Tests listed in §9 | create / retarget |

Do not add a `adapters/crawl/` package.

---

## 9. Testing

No network except `HTTPServer` on `127.0.0.1` (already used). Fixtures under `core/fixtures/` are frozen.

### Unit

- `programm.html` → two raw dicts with expected `title` / `url` / `start`; `::attr(href)`; missing field → `None`; two matching elements inside one item → first only; relative `href` resolved with `urljoin`.
- `rel: next` loads a second page and concatenates; `url_template` walks `{n}` until an empty page; the 50-page cap raises (monkeypatch the module constant `MAX_PAGES` to `2` and serve three non-empty pages — do not fetch 50 pages in CI).
- `robots.txt` disallow for the listing path raises; a 404 robots.txt allows the GET.
- Request `User-Agent` equals `HttpConfig.user_agent` (default `chreisplus/0.1`, and a custom value from `http.yml`).
- Rate-limit: two GETs to the same host call the delay primitive once with `rate_limit_seconds`.
- 429 then 200: succeeds after retry; 404: not retried, raises.
- Register: crawl YAML without `item_selector` or with empty `selectors` is invalid; ICS YAML without crawl fields stays valid; ICS YAML that includes `item_selector` is invalid.
- `manuell` still raises `NotImplementedError`. Crawl does not.

### Retarget “adapter throws” tests

These currently rely on crawl raising `NotImplementedError`. Point them at `adapter: manuell` instead (same YAML, change adapter, valid manuell register fields — manuell is allowed by `quelle.json` without crawl fields):

- `core/tests/test_e2e_beispiel_stadt.py` — `test_crawl_adapter_keeps_existing_files_and_alerts`
- `core/tests/test_runner.py` — `test_crawl_source_failed_with_alert` and any other crawl-as-failure case
- `core/tests/test_cli.py` — the crawl failure case

Rename test functions to `manuell` so the name matches the adapter.

### End-to-end / acceptance

1. `uv run --project core chreisplus run --instance core/beispiel-stadt --force` succeeds for the crawl source; at least one Aktivität file exists under `data/aktivitaeten/programm/`.
2. Second identical `--force` run → empty `git diff` under `data/` (`state/` may change). `first_seen` does not move.
3. `core/src/chreisplus/` contains no Zürich-specific strings (existing CI grep or equivalent still holds).
4. `OK_ADAPTERS` in e2e includes `crawl`.

No LLM call-counter tests. No live `gz-zh.ch`.

---

## 10. Out of scope reminders

Kosten UI, map, notifications, Decidim, n8n, user accounts, cookies, Firecrawl, Playwright, LLM classification of leftover fields, per-source Python adapters, live Zürich HTML. The escape hatch (a custom `fetch` module when selectors cannot represent a site) is still the concept’s documented exception; more than two or three of those means the adapter is wrong — count belongs in the Laufbericht in a later slice.

## 11. Follow-up outside this slice

These are not files in §8. They are named so they do not disappear between packages:

1. **Update the Notion Recon-Prompt** ([Recon Promp](https://app.notion.com/p/38f6f6354c4d80ff8f25db32389e1b71)) so the YAML draft for `adapter: crawl` includes `item_selector`, `selectors` (text / `::attr`), and optional `pagination` (`rel: next` or `url_template`) as in §4.2. Until that page matches this spec, the 31 inventory rows will not produce usable register files automatically.
2. **Licence review before live GZ YAML** — §6.1. Not a code task in this slice.
3. LLM extraction, item-count collapse warning, Playwright, HTTP byte cache — still non-goals here.
