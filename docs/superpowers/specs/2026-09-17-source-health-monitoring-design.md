# chreisplus — Source health monitoring

Date: 2026-09-17  
Status: draft for review  
Amends: `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md` §7 (mail on `severity: alert` is no longer the paging rule; Block 3/4 did not implement it). Fulfils the crawl handover’s deferred ~50 % item-count guard (`docs/superpowers/handovers/2026-09-01-crawl-adapter.md` §8).  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406)

This document is the implementation spec for **source-health monitoring**: classify every source run, log it to PocketBase, email `info@chreisplus.ch` only on failure transitions (and a recovery mail), and keep Git/JSON plus `state/run-report.json` as the fallback. It does not pick a public stale-data policy.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not add hosted services beyond the existing PocketBase and Infomaniak SMTP. Canonical entity JSON stays the only content source of truth; PocketBase holds the run log only.

---

## 1. Goal

When an organisation changes its website, a selector can match nothing — or only some cards / some fields — without the adapter raising. After this slice, every pipeline run records per-source health; a **failure** pages the operator once until the source recovers; a **warning** is logged and not mailed. A sharp item-count drop no longer deletes the missing files.

Success is the acceptance tests in §9, run offline in CI with fake PocketBase/SMTP.

## 2. Non-goals (this slice)

- Public stale-data behaviour (notice / hide / delete). Options are in §8; do not implement any of them here
- Auto-editing `quellen/*.yml` (`aktiv: false` stays a human Git change)
- Node sidecar, mail SaaS, Slack, n8n
- Changing adapter parse logic or the Notion Recon prompt
- Storing entity content in PocketBase
- Changing the process exit-code rule (still 1 only when every *due* source has `status=failed`)
- HTML mail, tracking pixels, or third-party analytics on operator mail

## 3. Current behaviour (do not regress)

Already shipped:

- `alerts[]` with `kind` + `severity` (`warn` | `alert`) in `state/run-report.json` ([`core/src/chreisplus/report.py`](../../../core/src/chreisplus/report.py), [`runner.py`](../../../core/src/chreisplus/runner.py))
- Delete only when the adapter returned usable ids (`observed` non-empty). Empty fetch or all-blank ids → no deletes. Partial collapse (some cards still match) **does** delete today — this spec closes that hole
- `--dry-run` fetches and reports, writes nothing under `data/` or `state/`
- `state/source_runs.json` is `{source_id: iso}` for frequenz and Quellenverzeichnis Stand
- PocketBase v0.40.2 collections `meldungen` and `abos`, all API rules `null`
- Infomaniak SMTP in Node (`SMTP_*`); Python currently has no PB or mail client

## 4. Health model

Keep `status` as the adapter outcome: `ok` | `failed` | `skipped`.

Add `health` on every source entry of the run report: `ok` | `warn` | `fail`. Mail only on `health=fail` (not on every `severity: alert` — that would page on `media_preserved`).

Also add `item_count` (usable raw ids this run, `observed`) and `previous_item_count` (entity JSON files on disk for this source **at the start of the source**, before upserts). Skipped / fetch-failed sources use `item_count: 0`.

Worst wins: `fail` > `warn` > `ok`. All matching alerts stay in `alerts[]`.

### 4.1 Failure (`health=fail`) — log + email on transition

| Condition | Alert | Deletes |
|-----------|--------|---------|
| Adapter exception, 30s timeout, robots.txt non-404, unparseable payload, geo `required` with 0 resolved, organisation batch with >1 record | existing `source_failed` / `alert` | none (early return) |
| Fetch OK, 0 usable ids, source already had files | existing `zero_records` / `alert` | none |
| `item_count <= 50%` of `previous_item_count` and previous `>= 6` | new `item_count_drop` / `alert` with `previous`, `current` | **suppressed** |
| Among observed records (`>= 5`), `>= 50%` have a transform/schema error (error has `external_id`) | new `required_fields_missing` / `alert` with `rate` | normal (ids still observed are kept) |

Skip drop detection when `observed == 0` (zero_records covers it) or `status == failed`. Skip error-rate when `observed < 5`.

### 4.2 Warning (`health=warn`) — log, no email

| Condition | Alert | Deletes |
|-----------|--------|---------|
| Fetch OK, 0 records, source never had files | existing `zero_records` / `warn` | none |
| Drop `>= 30%` and `< 50%` (remaining ratio `0.5 < r <= 0.7`), previous `>= 6` | new `item_count_drop` / `warn` | allowed |
| Observed `>= 5` and error rate `>= 20%` and `< 50%` | new `required_fields_missing` / `warn` | allowed |
| Any remaining `warn` alert (geo, enrichment, `media_failed`) | existing | unchanged |
| `media_preserved` (even if alert `severity` is `alert`) | existing | unchanged |

### 4.3 OK

Attempted source with none of the above. Skipped sources (`inactive` / `not due`) are `status=skipped`, `health=ok`.

### 4.4 `source_runs.json`

Update only when `health` is `ok` or `warn`. On `fail`, leave the last good Stand so Quellenverzeichnis does not look freshly harvested. Broken sources stay due and are retried on the next invocation.

`last_seen` still updates for records actually upserted on this run.

### 4.5 `--dry-run` and exit code

`--dry-run` classifies and prints `health` in the JSON report. It writes no PocketBase row and sends no mail.

Exit code unchanged. PocketBase/SMTP must never change it.

## 5. Architecture

Python in-process, after canonical writes for that source, best-effort log:

```
quellen/*.yml → _run_source → classify health → disk JSON
                                    ↓
                            run-report.json (always)
                                    ↓
                     best-effort PocketBase + SMTP
                     (exceptions → extra warn alerts)
```

No new Python dependencies. Do **not** send PocketBase HTTP through [`adapters/http.py`](../../../core/src/chreisplus/adapters/http.py) (that layer enforces robots.txt).

Units:

| File | Responsibility |
|------|----------------|
| `core/src/chreisplus/health.py` | Pure `classify_source_health` + thresholds + extra alerts |
| `core/src/chreisplus/health_log.py` | Env, PB client, SMTP, debounce, `log_source_run` |
| `core/src/chreisplus/runner.py` | Count previous files at start; classify before deletes; update `source_runs` only on ok/warn; call `log_source_run` when not dry-run |
| `core/src/chreisplus/report.py` | `health`, `item_count`, `previous_item_count` on `source_report` |
| `core/pocketbase/pb_migrations/1789747200_quellen_laeufe.js` | Collection |
| `core/pocketbase/pb_hooks/quellen_laeufe.pb.js` | 90-day prune cron |
| Diagnosis `/de/` | Per-source health table from `run-report.json` (fallback UI) |

## 6. PocketBase collection `quellen_laeufe`

Admin-only: `listRule`, `viewRule`, `createRule`, `updateRule`, `deleteRule` all `null`. Never store entity documents.

| Field | Type | Notes |
|-------|------|--------|
| `source_id` | text, required | |
| `instance` | text, required | `instance_dir.name` |
| `gelaufen_am` | date, required | |
| `status` | select required | `ok`, `failed`, `skipped` |
| `health` | select required | `ok`, `warn`, `fail` |
| `item_count` | number, onlyInt | omit schema `required` so `0` is allowed |
| `previous_item_count` | number, onlyInt | optional |
| `error_message` | text, max 2000 | first fail/warn reason |
| `alerts` | json | that source’s `alerts[]` |
| `source_url` | text, max 2000 | not `url` type (`file:` must be allowed) |
| `mail_sent` | bool | omit schema `required` (false is valid) |
| `mail_kind` | select | `failure`, `recovery`; optional |
| `created`, `updated` | autodate | required in 0.40.2 JS migrations |

Index: `(instance, source_id, gelaufen_am)` for “latest row” queries.

**Retention: 90 days.** Hook cron daily deletes rows with `gelaufen_am` older than 90 days.

Python uses `PB_API_TOKEN` and optional `PB_URL` (default `http://127.0.0.1:8090`). Collection name `quellen_laeufe` (optional override `PB_QUELLEN_LAEUFE_COLLECTION`). If `PB_API_TOKEN` is unset, skip logging **silently** (CI). If the token is set and the request fails, append `health_log_failed` / `warn` to that source’s `alerts[]` and continue.

## 7. Email

Same Infomaniak SMTP as Meldung: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Port 587 → `SMTP` + `STARTTLS`; port 465 → `SMTP_SSL`. Plain text only (`email.message.EmailMessage.set_content`). No HTML, no tracking headers beyond normal SMTP.

- To: `PIPELINE_ALERT_EMAIL` if set, else `info@chreisplus.ch`
- Public links: `CHREISPLUS_SITE` origin + `/de/` and `/de/quellen/`. If unset, omit those lines

**Failure subject:** `chreisplus: Quelle {source_id} fehlgeschlagen`  
Body lines: name, id, status, health, error_message, `item_count` vs `previous_item_count`, source URL, last `health=ok` timestamp (current `source_runs.json` value, which was not updated), diagnosis and Quellenverzeichnis URLs when `CHREISPLUS_SITE` is set.

**Recovery subject:** `chreisplus: Quelle {source_id} wieder in Ordnung`  
Body: id, this run’s `item_count`, `gelaufen_am`.

### 7.1 Debounce

Query the latest `quellen_laeufe` row for `(instance, source_id)` **before** inserting this run.

- Failure mail: previous `health` was not `fail`, **or** previous was `fail` and `mail_sent` is false (SMTP retry)
- No mail while it stays `fail` after a successful failure mail
- Recovery mail: this `health` is `ok` and previous was `fail`
- `warn` never mails
- If PocketBase is unreachable: **do not mail** (cannot debounce). Run report is the fallback
- Insert the row first with `mail_sent=false`. After SMTP succeeds, PATCH `mail_sent=true` and `mail_kind`. If SMTP fails, leave `mail_sent=false` and append `health_mail_failed` / `warn`

Missing SMTP env when a mail is required: same as SMTP failure (`health_mail_failed`), row stays in PB.

## 8. Stale data (not in this slice)

Clock: days since last `health=ok` for that source. Candidate N: 7 / 14 / 30.

- **A. Notice** on cards/detail; entries stay listed
- **B. Soft-hide** from list/map/agenda; detail URL still 200
- **C. Hard-hide** from the public site; files stay on disk
- **D. Auto-delete after N days** — fights the delete guard; weak
- **E. Operator only** — human sets `aktiv: false`; data remains

Pick in a follow-up. This slice ships logging + mail without a public catalogue change.

## 9. Repair (operator, not code)

1. Failure mail arrives
2. Open the source URL and `quellen/{id}.yml`. Recon: existing Notion prompt (CSS `item_selector` / `selectors`)
3. `uv run --project core chreisplus run --instance <path> --force --dry-run` — check `item_count`, `health`, and that `removed` is not a surprise
4. Real run
5. Recovery mail. If the source was `aktiv: false`, set `aktiv: true` in Git

The pipeline never rewrites YAML.

## 10. Testing

Offline. Fake HTTP opener and fake SMTP. CI must not require PocketBase or a mail server.

**Unit**

- Threshold matrix for `classify_source_health` (fail/warn/ok, suppress_deletes, extra kinds)
- `decide_mail` transitions and retry-when-`mail_sent=false`
- Mail bodies are plain text, contain the required lines, contain no HTML
- PB client POST/GET/PATCH paths and filter escaping
- `log_source_run` skips when token unset; PB down → no mail + warn alert; SMTP down → row stored, `mail_sent` false

**Runner**

- Empty payload after prior files: `health=fail`, no deletes, `source_runs` **unchanged**
- First-run zero records: `health=warn`, `source_runs` written
- 8 files then 3 observed: `item_count_drop` fail, files still 8, `source_runs` unchanged
- 10 files then 6 observed: drop warn, 4 removed
- `--dry-run` still writes no `data/` / `state/` and does not call the logger
- Logger exception does not change exit code or disk bytes

**Web**

- Diagnosis table lists source id, status, health from `run-report.json`
- Reports without `health` still build (show `—`)

**PocketBase**

- Migration source contract: collection name, null rules, field names, bool `required` absent on `mail_sent`, number `required` absent on `item_count`

## 11. Out of scope reminders

Stale-data A–E, Notion recon edits, new adapters, DuckDB, third-party mail, auto-disable sources, storing content in PocketBase.
