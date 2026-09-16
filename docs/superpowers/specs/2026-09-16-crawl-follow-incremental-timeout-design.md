# Crawl follow: incremental detail fetch and per-source adapter timeout

**Datum:** 2026-09-16
**Status:** draft for review
**Vorgänger:**
[2026-09-15-gz-zh-follow-beschreibung-design.md](./2026-09-15-gz-zh-follow-beschreibung-design.md),
[2026-08-28-block1-pipeline-scaffold-design.md](./2026-08-28-block1-pipeline-scaffold-design.md),
[2026-08-29-crawl-adapter-design.md](./2026-08-29-crawl-adapter-design.md)

## 1. Goal

A crawl source with `follow` can finish a **one-time backfill** of every live
detail page, then on later runs only follow **new**, **listing-changed**, or
**not-yet-followed** records.

The runner wall clock that currently kills `gz-zh` after 30 seconds becomes
**per-source**. GZ Aktivitäten get 1800 seconds so the first fill (~1095
sequential GETs at `rate_limit_seconds: 1`) can complete and upsert. Later
nights stay listing + Ajax plus a small number of detail GETs. Sources that
omit the override keep 30 seconds.

`gz-zh-standorte` is unchanged (no `follow`).

## 2. Non-goals

- HTTP `ETag` / `Last-Modified` / 304 (GZ sends none; a conditional GET per
  Aktivität would still be ~17 minutes every night)
- Parallel follow, a second rate limit, or changing the 1 req/s default
- Drip-fill across many 30-second nights
- Web UI badges for Neu / Abgesagt / Ausgebucht / Verschoben
- `follow` on `gz-zh-standorte`
- Raising the global default for sources that omit `adapter_timeout_s`
- Changing HTTP socket `timeout_s` (still 30 seconds per request)
- Live fetches of `gz-zh.ch` in CI

## 3. Why 30 seconds fails

`_fetch_with_timeout` wraps the **whole** `fetch_batch` in
`ADAPTER_TIMEOUT_S = 30`. Follow runs inside that call, sequentially, after
listing and Ajax. On timeout the runner marks the source `failed` and skips
upserts, deletes, and `source_runs`. Existing files stay. The next `frequenz:
taeglich` run is due again and dies in the same place.

GZ listing pages do not include the detail block. Recon (2026-09-16): neither
the listing nor a detail URL sends `ETag` or `Last-Modified`
(`cache-control: max-age=0`). Status labels **Neu**, **Abgesagt**,
**Ausgebucht**, **Verschoben** are CSS `::before` on article classes
`.neu`, `.abgesagt`, `.ausgebucht`, `.verschoben`, not HTTP validators.

## 4. Architecture

```
load follow_fingerprints.json + entity index
  → listing / wordpress_ajax
  → enrichments
  → follow: GET only if new, fingerprint changed, or followed is false
  → transform
  → carry-forward beschreibung on skipped keys
  → upsert + delete_missing
  → write fingerprints (source ok only)
```

Two independent pieces:

1. **`adapter_timeout_s` on the Quelle** — runner wall clock for that source’s
   `fetch_batch`. Default 30. Distinct from HTTP `timeout_s`.
2. **Skip follow when the listing fingerprint matches and the record was
   already followed** — `_apply_follow` does not GET; the runner copies stored
   follow-mapped canonical fields onto the new document so upsert does not
   wipe them.

The crawl adapter does not import `instance-zuerich/` and does not open entity
files. The runner passes a prior map keyed by `upsert_key`.

## 5. `adapter_timeout_s`

Optional top-level Quelle field, valid on **any** adapter (runner concern, not
crawl-only).

| YAML | Meaning |
|---|---|
| omitted | `ADAPTER_TIMEOUT_S` (30) |
| number > 0 | wall clock seconds for `future.result(timeout=…)` |
| 0, negative, non-number | schema-invalid; source `failed` at load |

`_fetch_with_timeout` uses the source value. The error is
`adapter {adapter!r} timed out after {n}s` with **that** `n`.

`gz-zh.yml` sets `adapter_timeout_s: 1800`. Budget: listing + Ajax + robots +
~1095 follows at 1 req/s (~17 minutes) plus retries and slow pages. After
backfill the long timeout is headroom for a busy day, not a licence to
re-fetch every detail. Other Zürich sources omit the field.

This amends Block 1 §7 item 4: adapter timeout is `adapter_timeout_s` when
set, otherwise 30 seconds. Failure semantics are unchanged (files,
`last_seen`, `source_runs` untouched).

## 6. Listing fingerprint and skip

After listing and enrichments, each record has raw fields. The fingerprint is
SHA-256 of canonical JSON (`sort_keys=True`, compact separators, UTF-8,
`ensure_ascii=False`, `default=str`) over **all raw keys except**
`follow.selectors` keys. Follow-filled fields (`detail` on GZ) must not enter
the hash.

`gz-zh.yml` adds a listing selector for the article `class` (e.g. `flags:
::attr(class)`). That string is **not** mapped into the canonical document. It
puts `.neu` / `.abgesagt` / `.ausgebucht` / `.verschoben` (and other classes)
into the fingerprint. A theme-wide class change re-follows every card once;
that is accepted.

Skip GET when **all** of:

- prior row exists for this `upsert_key`
- `prior.fingerprint` equals the current hash
- `prior.followed` is true

The runner **omits** prior keys that have no entity file, so a deleted file
with a leftover fingerprint is treated as new and followed again.

Otherwise GET. New URL, missing state row, `followed: false`, or any listing
field change (title, dates, location, sparten, termine, flags) → GET.

Empty `.partial` after a **successful** GET still sets `followed: true`.
Those rows are not re-fetched every night. “Missing beschreibung” on disk is
**not** the skip predicate; `followed` is. A listing-only file from before
this slice has no state row → GET.

`get_payload` failure stays `follow_failed` (`warn`). Do not set `followed`.
Next due run retries. `follow_missing` unchanged.

`required: true` fails only if at least one record **needed** a GET this run
and zero of those GETs succeeded. All-skipped (already followed) is `ok`.

## 7. Carry-forward

Upsert replaces the whole document. A skipped follow leaves selector keys
unset, so mapping would write `beschreibung: null` and wipe stored text.

After `transform_record`, for each upsert key in the batch’s skipped-follow
set: look at mapping entries whose `path` is a `follow.selectors` key (on GZ,
`beschreibung` ← `path: detail`). If the new document has null at that
mapping key and the existing file has a non-null value there, copy it.

Carry-forward runs only on skip keys after a completed batch. A successful
follow whose selector misses **clears** the field (no copy). Timeout and
adapter exceptions never merge into disk.

## 8. State: `state/follow_fingerprints.json`

```json
{
  "gz-zh": {
    "gz-zh:https://gz-zh.ch/gz-loogarten/angebote/fullbody-hit-2/": {
      "fingerprint": "<sha256 hex>",
      "followed": true
    }
  }
}
```

Missing file → empty prior (full follow under that source’s timeout).
Unreadable or invalid JSON → that source `failed` **before** fetch, with
`source_failed`. Deleting the file is the explicit full-follow lever.

Write only when the source finishes `ok` (same gate as `source_runs`):

- successful GET → store current fingerprint and `followed: true`
- skip → keep the existing row (already current)
- `follow_failed` / `follow_missing` → do not mark `followed`; leave a
  previous row as-is so a listing change still retries
- ids removed by `delete_missing` → drop from this source’s map

`--dry-run` does not write the file.

## 9. Data flow (one source)

1. Load Quelle; invalid `adapter_timeout_s` fails here.
2. Load fingerprints for this source id; on invalid JSON fail before fetch.
3. `fetch_batch(..., follow_prior=…)` with
   `{upsert_key: {fingerprint, followed}}` only for keys that still have an
   entity file.
4. Listing / Ajax / enrichments unchanged.
5. `_apply_follow` skips or GETs; batch records skipped keys.
6. Transform; carry-forward on skipped keys.
7. Upsert; `delete_missing` if the adapter returned without error and the
   observed set is non-empty.
8. Persist fingerprints and `source_runs`.

## 10. Error handling (summary)

| Event | Disk | Fingerprints | Report |
|---|---|---|---|
| `fetch_batch` exceeds `adapter_timeout_s` | unchanged | unchanged | `failed`, `source_failed` |
| Invalid fingerprint file | unchanged | unchanged | `failed` before fetch |
| Per-record follow GET fails | listing still upserts | that key not `followed` | `follow_failed` warn |
| All records skipped, `required: true` | upsert listing | unchanged rows | `ok` |
| Record gone from listing | deleted | row dropped | `removed` |
| Empty `.partial` after successful GET | `beschreibung` null | `followed: true` | `ok` |

HTTP socket timeout, retries, and robots stay as in the crawl HTTP spec.

## 11. Operator notes

The first successful `gz-zh` run after this lands (nightly or
`stage-release.sh --force`) may take up to 30 minutes. Later nights should
finish in seconds plus one GET per new or changed card. There is no pipeline
timeout around `chreisplus run` in `stage-release.sh`; 1800 seconds is the
adapter cap, not a shell cap.

## 12. Tests

No network to `gz-zh.ch`. `file:` and the existing crawl HTTPServer.

1. **Loader / schema:** `adapter_timeout_s` loads; omitted → runner 30;
   `0` / negative / non-number invalid. `gz-zh.yml` has `1800` and a class
   selector. Non-crawl YAML may set `adapter_timeout_s`.
2. **Wall clock:** slow `fetch_batch`; source timeout `0.2` → `failed`,
   files and fingerprint file byte-identical; timeout `2` → `ok`. Message
   contains that source’s seconds.
3. **Skip vs GET:** HTTPServer. Matching fingerprint + `followed` + existing
   file → zero detail GETs; `beschreibung` kept. New URL → GET. Class change
   `neu` → `abgesagt` → GET. Missing row, `followed: false`, or fingerprint
   without a file → GET.
4. **Carry-forward vs clear:** skip + on-disk `beschreibung` → text kept.
   Successful follow with empty `.partial` → `beschreibung` null.
5. **Retries:** `follow_failed` does not set `followed`; next run GETs.
   `required: true` with every record skipped → `ok`.
6. **e2e GZ fixtures:** two `chreisplus run`s; first writes
   `beschreibung.de`; second does not fetch detail files again.
7. **Invalid fingerprint JSON:** source `failed`, no listing fetch.

`beispiel-stadt` omits `adapter_timeout_s` and `follow`.

## 13. Files

| Path | Change |
|---|---|
| `core/schemas/quelle.json` | optional `adapter_timeout_s` |
| `core/src/chreisplus/register/models.py` | `Source.adapter_timeout_s` |
| `core/src/chreisplus/register/loader.py` | pass through |
| `core/src/chreisplus/runner.py` | per-source timeout; prior map; carry-forward; persist fingerprints |
| `core/src/chreisplus/adapters/registry.py` | pass `follow_prior` into crawl |
| `core/src/chreisplus/adapters/crawl.py` | skip GET; skipped-key set |
| `core/src/chreisplus/adapters/result.py` | skipped-follow keys on `AdapterBatch` |
| `core/tests/register/test_loader.py` | schema cases |
| `core/tests/test_runner.py` | timeout override; fingerprints; carry-forward |
| `core/tests/adapters/test_crawl.py` | skip vs GET |
| `core/tests/test_zuerich_gz_quellen_load.py` | `1800` + class selector |
| `core/tests/test_e2e_gz_zh.py` | second run does not re-follow |
| `instance-zuerich/quellen/gz-zh.yml` | `adapter_timeout_s: 1800`; class selector |

## 14. Follow-ups (not this slice)

- Surface Neu / Abgesagt / Ausgebucht / Verschoben in the web UI
- Per-source timeout in `http.yml` instead of Quelle YAML
- Dynamic timeout from pending follow count
- `Last-Modified` if GZ ever starts sending validators
