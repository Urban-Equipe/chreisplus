# chreisplus — Quellen aktiv toggle

Date: 2026-09-17  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406)  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) — *Quellregister-Eintrag*  
Amends: `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md` §6–§7 (`aktiv` is no longer the runtime crawl switch when PocketBase is configured; `--force` does not override a PocketBase off; a configured PocketBase outage exits 1)  
Amends: `docs/superpowers/specs/2026-09-14-quellenverzeichnis-design.md` §3–§4 (directory visibility follows `state/quellen_aktiv.json` when that file exists, not YAML `aktiv`)  
Amends: `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md` (exports are built from `loadEntities`, which drops off sources)  
Amends: `docs/ARCHITEKTUR.md` (PocketBase also holds the live Quellen on/off switch; entity JSON stays on disk)

This spec is the implementation contract for a **no-code per-source crawl and publish switch** in PocketBase Admin. Adapter YAML stays hand-written. Admins turn a source off without editing Git; the next pipeline run does not crawl it; a rebuild-only release hides its entries from HTML, search, and exports until it is turned on again.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not add hosted services beyond the existing PocketBase. Canonical entity JSON stays the content source of truth; PocketBase stores the toggle, not entity documents.

---

## 1. Goal

An admin can open PocketBase, see every harvested source, and toggle `aktiv` on a single YAML source. Off means: no further crawls, and the public site stops listing that source’s entries (Liste, Karte, Agenda, detail URLs, Quellenverzeichnis, Pagefind, Open Data exports). Disk JSON is not deleted. On again restores publish and crawling without a Git change.

Success is the acceptance tests in §9, run offline in CI with fake PocketBase HTTP. The rebuild hook is not executed in CI.

## 2. Non-goals (this slice)

- Auto-editing `quellen/*.yml`
- Deleting or rewriting canonical entity JSON or `data/bilder/`
- Hiding image files that remain reachable by direct URL under `/bilder/`
- Custom admin UI outside stock PocketBase Admin
- Organisation-level master switch (per YAML source only)
- Source-health mail / `quellen_laeufe` (separate spec)
- Changing Caddy static-first serving
- Running `chreisplus run --force` on toggle (that would recrawl)
- Changing Apache vs CC BY-SA 4.0
- English locale
- Storing entity content in PocketBase

## 3. Decisions

| Topic | Choice |
|---|---|
| Grain | One PocketBase row per YAML source (`instance` + `source_id`) |
| Runtime switch | PocketBase `aktiv` after the row exists |
| YAML `aktiv` | Seeds a **new** PocketBase row only. Also the local flag when `PB_API_TOKEN` is unset |
| Default | New YAML → new row `aktiv: true` (unless YAML says `false`) |
| Existing row | Never overwrite `aktiv`. Update `name` / `organisation` when they differ |
| Hide | HTML + search + exports. Files stay on disk |
| Site update | Rebuild-only atomic release (no crawl). Old `current/` stays live until `ln -sfn` |
| Crawl update | Next `chreisplus run` (including `--force`) skips off sources |
| Fail-open | No token: YAML `aktiv`, CI unchanged |
| Fail-closed | Token set and PocketBase down: crawl nothing, do not rewrite the snapshot, exit 1; rebuild-only does not switch `current/` |
| Admin list | All rows, including `aktiv: false`, so they can be turned on again |
| `--dry-run` | Honours the same map; writes no snapshot and triggers no rebuild |
| `--force` | Does not override PocketBase off |

## 4. Architecture

```
quellen/*.yml
    → sync (upsert missing PB rows, read toggles)
    → state/quellen_aktiv.json
    → crawl only when effective aktiv is true
           ↓
Admin toggles PB.aktiv
    → hook POST rebuild URL (only if aktiv actually changed)
    → rebuild-only: rsync current instance → sync snapshot from PB
      → astro build → ln -sfn current/ → Node reload
           ↓
loadEntities / Quellenverzeichnis / exports / Pagefind
    ← snapshot off-set
```

YAML remains the adapter definition. PocketBase stores the live switch. The public site does not call PocketBase; it reads `state/quellen_aktiv.json`.

Units:

| File | Responsibility |
|------|----------------|
| `core/pocketbase/pb_migrations/1789862400_quellen.js` | Collection `quellen` |
| `core/pocketbase/pb_hooks/quellen.pb.js` | Freeze `hinweis` text; POST rebuild when `aktiv` changes |
| `core/src/chreisplus/quellen_aktiv.py` | Env, PB HTTP (not `adapters/http.py`), upsert, snapshot read/write |
| `core/src/chreisplus/cli.py` | `chreisplus quellen-aktiv --instance <path>` |
| `core/src/chreisplus/runner.py` | Sync before fetch; skip off sources; fail closed |
| `core/web/src/lib/quellen/aktiv.ts` | Off-set from snapshot |
| `core/web/src/lib/load-entities.ts` | Drop entities whose `source` is off |
| `core/web/src/lib/quellen/register.ts` | Directory uses snapshot when present |
| `docs/deploy/rebuild-site.sh` | Rebuild-only atomic release (no pipeline `--force`) |

## 5. PocketBase collection `quellen`

Admin-only: `listRule`, `viewRule`, `createRule`, `updateRule`, `deleteRule` all `null`. Stock Admin UI only.

| Field | Type | Notes |
|-------|------|--------|
| `hinweis` | text, max 500 | First field. Always the exact caution in §5.1. Not presentable in the table |
| `source_id` | text, required | YAML `id` |
| `instance` | text, required | `instance_dir.name` (production tree is `…/instance` → `"instance"`) |
| `name` | text, required | YAML source `name` (admin list) |
| `organisation` | text, required | YAML `organisation.name` |
| `aktiv` | bool | Omit schema `required` (that means “must be true”). Create sends the seed value explicitly |
| `created`, `updated` | autodate | Required in 0.40.2 JS migrations |

Unique index: `(instance, source_id)` named `idx_quellen_source`.

Python uses `PB_API_TOKEN` and optional `PB_URL` (default `http://127.0.0.1:8090`). Collection name `quellen` (optional override `PB_QUELLEN_COLLECTION`). Do **not** send this HTTP through [`adapters/http.py`](../../../core/src/chreisplus/adapters/http.py) (robots.txt).

### 5.1 Caution on the toggle form

Exact `hinweis` value, German, frozen:

```
Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.
```

`onRecordCreate` and `onRecordUpdate` always set that string (admins cannot keep an edit). List view columns stay `name`, `organisation`, `aktiv`.

### 5.2 Rebuild hook

`onRecordAfterUpdateSuccess` for `quellen`: if `original().getBool("aktiv")` differs from the saved `aktiv`, POST `QUELLEN_REBUILD_URL`.

- Env unset or blank: do not POST; PocketBase save still succeeds. Crawls follow on the next pipeline run; the site waits for a manual publish.
- Optional `QUELLEN_REBUILD_TOKEN`: send `Authorization: Bearer <token>` when set.
- Body: JSON `{"reason":"quellen.aktiv","source_id":"<id>","instance":"<instance>"}`. No entity payloads.
- Create (pipeline upsert of a new row) does **not** trigger a rebuild.
- Name/organisation patches that leave `aktiv` unchanged do **not** trigger a rebuild.
- The hook does not serialise rebuilds. The receiver does (§7).

## 6. Effective `aktiv` map

`instance` key is `Path(instance_dir).name`.

**Sync** (`sync_quellen_aktiv`):

1. Load every `quellen/*.yml` (same loader as the runner).
2. If `PB_API_TOKEN` is missing or blank: effective map = YAML `aktiv` per source. Write snapshot unless `dry_run`. Return ok.
3. If token is set: for each YAML source, list with filter `instance = "{instance}" && source_id = "{id}"` (escape `"` and `\` in both values). Zero rows → POST create with `source_id`, `instance`, `name`, `organisation`, `aktiv` = YAML `aktiv`. Omit `hinweis` (the create hook fills it). More than one row → sync failure. One row → PATCH `name` / `organisation` only when they differ. Never PATCH `aktiv` or `hinweis`.
4. Effective map = PocketBase `aktiv` for each YAML id. Write snapshot unless `dry_run`.
5. Token set and any HTTP/network error: do not write snapshot; return failure.

Snapshot path: `{instance}/state/quellen_aktiv.json`.

```json
{
  "instance": "beispiel-stadt",
  "quellen": {
    "kalender": true,
    "orte": false
  }
}
```

Keys are YAML `id`s from the last successful sync. Values are booleans.

CLI: `uv run --project core chreisplus quellen-aktiv --instance <path>` runs sync (not dry-run) and exits `0` or `1`.

### 6.1 Runner

Before any adapter fetch:

- Call sync (skip snapshot write when `--dry-run`).
- On sync failure: do not fetch; every YAML source `status=skipped`, `skip_reason=pocketbase unavailable`; **exit 1** (narrow exception to Block 1’s “all skipped → 0” rule). Snapshot unchanged.
- On success: `aktiv: false` in the effective map → `status=skipped`, `skip_reason=inactive`. `--force` does not recrawl those sources. YAML `aktiv` is ignored when a token was used.

### 6.2 Publish filter

Helper reads the snapshot. Missing file: no extra hiding in `loadEntities`; Quellenverzeichnis keeps today’s YAML `aktiv` filter.

Malformed snapshot (not an object, missing `quellen`, non-bool values): **throw** and fail the Astro build. Do not fail-open on garbage.

When the file is valid:

- `loadEntities`: drop a record when `quellen[entity.source] === false`. Missing key → keep (same as on).
- Quellenverzeichnis: list a YAML source when `quellen[id] !== false` (missing key → fall back to YAML `aktiv`). Org cards with no remaining source disappear. Counts come from the already-filtered `loadEntities`.
- Exports use `loadEntities` → follow.
- Pagefind indexes built HTML → follow.
- Detail routes with no remaining entity → existing empty/404 behaviour after rebuild (static file absent).

`organisation` JSON is filtered the same way if its `source` is off; there is still no public `/de/organisation/` route.

## 7. Rebuild-only release

New operator script `docs/deploy/rebuild-site.sh`, sibling of `stage-release.sh`. It does **not** call `chreisplus run` or `--force`.

1. Take a lock (`flock`). If a run is in progress, set a “run again” flag and return. When the in-flight run finishes, start **one** more run if the flag is set (latest toggle wins; do not replay every intermediate).
2. Stage `releases/$STAMP/` from `current/` (instance + core), same rsync pattern as `stage-release.sh`.
3. `chreisplus quellen-aktiv --instance "$STAGED/instance"`. Non-zero → delete/abandon the stamp; **do not** `ln -sfn`. Live site unchanged.
4. `npm run build` with the same env as `stage-release.sh`, then validate `build-meta.json`. Either failure → abandon the stamp; **do not** `ln -sfn`.
5. `ln -sfn` then reload Node SSR.

No planned downtime for static files: visitors keep the old tree until the symlink flips. Agenda / `zeit/` may 503 during the Node reload (same as a normal deploy).

Until step 5, PocketBase already stores off (so the next crawl skips) while old HTML still shows the source.

`QUELLEN_REBUILD_URL` points at a local endpoint that starts this script (systemd oneshot, or equivalent). This spec does not add a public internet webhook; bind to localhost and require the bearer token when configured.

## 8. Error handling (summary)

| Situation | Behaviour |
|---|---|
| No `PB_API_TOKEN` | YAML `aktiv`; snapshot written to match; no HTTP; no hook |
| Token set, PB down, pipeline | Skip all crawls; snapshot unchanged; exit 1 |
| Token set, PB down, rebuild-only | Do not switch `current/` |
| Rebuild URL unset | Toggle saves; no POST; site waits for manual publish |
| Overlapping toggles | Lock + one follow-up run |
| New YAML, no row | Upsert on (from YAML) before crawl |
| YAML deleted | Leave the PocketBase row; nothing to crawl; hide-set is snapshot offs only |
| `--dry-run` | Same skips; no snapshot write; no rebuild |

## 9. Testing

Offline. Fake HTTP opener. CI must not require PocketBase or a rebuild.

**Python**

- Create: YAML `aktiv: true` → POST body has `aktiv: true` and no `hinweis`. Second sync does not PATCH `aktiv` after the row was set `false`.
- Name change PATCHes `name` only.
- No token: no HTTP; snapshot matches YAML `aktiv`.
- Token set, PB down: no crawls; snapshot bytes unchanged; exit 1.
- Off in PocketBase: `skip_reason=inactive` with `--force`.
- `--dry-run`: same skips; no `state/quellen_aktiv.json` write.
- Snapshot shape: `instance` string + `quellen` map of bools.

**Web**

- Fixture snapshot with one source `false`: `loadEntities` omits those records; list/map/agenda/detail/export tests see them gone; Quellenverzeichnis omits the source (and the org card if empty).
- Missing snapshot: mini-instance and `beispiel-stadt` builds stay as today (YAML `aktiv` on the directory; full `loadEntities`).
- Malformed snapshot: `loadEntities` / directory load throws.

**PocketBase**

- Migration source contract: collection `quellen`, null rules, unique index name, `aktiv` without boolean `required`, `hinweis` first, autodate `created`/`updated`.
- Hook source: exact caution string; `onRecordAfterUpdateSuccess` POSTs only when `aktiv` changed; no POST when env is empty.

**Out of CI:** operator smoke documented in `core/pocketbase/README.md`: toggle off → rebuild → public URL gone → toggle on → URL back. Not part of `pytest` / `npm test`.

## 10. Out of scope reminders

Health monitoring, auto-disable on item-count drop, deleting disk JSON, unpublishing `/bilder/`, org-level toggle, custom Admin chrome beyond `hinweis`.
