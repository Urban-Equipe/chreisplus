# chreisplus — Saison theme select

Date: 2026-09-28  
Status: draft for review  
Amends: `docs/superpowers/specs/2026-09-07-block2.9-theming-design.md` §3.3 (`active_season` in `theme.yml` remains the palette file and the no-PocketBase default; a valid `state/saison.json` selects which of the four palettes the build uses)  
Amends: `docs/ARCHITEKTUR.md` (PocketBase also holds the live season; the public site still does not call PocketBase)

This spec is the implementation contract for an **admin-only season select** in stock PocketBase Admin. The four palettes stay in `{instance}/theme.yml`. An admin chooses `fruehling`, `sommer`, `herbst`, or `winter`. Saving a change starts the same rebuild-only release as a Quellen `aktiv` toggle. The public site has no season switch.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not add hosted services beyond the existing PocketBase. Do not edit hex colors, logos, or fonts from Admin.

---

## 1. Goal

An admin opens PocketBase Admin, sees one `saison` row for the instance, and sets the live season. The next rebuild paints Aktivität, Ressource, and Treffpunkt with that season’s colors from `theme.yml`. Until the rebuild’s symlink flips, the previous site stays up.

Success is the acceptance tests in §9, run offline in CI with fake PocketBase HTTP. The rebuild hook is not executed in CI.

## 2. Non-goals

- Editing hex colors, neutrals, logo, fonts, or icons
- A public or end-user season toggle
- A second rebuild URL or a different rebuild script
- Rewriting `active_season` inside `theme.yml`
- Custom admin UI outside stock PocketBase Admin
- English locale

## 3. Decisions

| Topic | Choice |
|---|---|
| Grain | One PocketBase row per instance directory name |
| Stored values | `fruehling`, `sommer`, `herbst`, `winter` (shown as those keys) |
| Palettes | Always `theme.yml` `seasons.*.types` |
| Seed | Missing row → create from `theme.yml` `active_season`. Never overwrite `saison` later |
| No token | Do not call PocketBase. Remove `state/saison.json` if present. `loadTheme` uses `theme.yml` |
| Token set, PB down or bad value | Do not write the snapshot. Exit 1. Do not switch `current/` |
| Site update | Existing `docs/deploy/rebuild-site.sh` (no `chreisplus run`, no `--force`) |
| Create | Does not POST a rebuild (seeding during a rebuild must not start another) |
| Update | POST only when `saison` changed |
| `--dry-run` | Same read and decision; no snapshot write and no snapshot delete |

## 4. Architecture

```
theme.yml (four palettes + active_season default)
    → sync (create missing PB row, read saison)
    → state/saison.json
    → loadTheme uses that season’s palette
           ↓
Admin changes PB.saison
    → hook POST QUELLEN_REBUILD_URL (only if saison changed)
    → rebuild-site.sh: quellen-aktiv, then saison sync, then astro build
      → ln -sfn current/ → Node reload
```

`theme.yml` remains the palette source. PocketBase stores the live season key. The public site does not call PocketBase.

| File | Responsibility |
|------|----------------|
| `core/pocketbase/pb_migrations/1790583780_saison.js` | Collection `saison` |
| `core/pocketbase/pb_hooks/saison.pb.js` | Freeze `hinweis`; POST rebuild when `saison` changes |
| `core/src/chreisplus/saison.py` | Env, PB HTTP (not `adapters/http.py`), create-if-missing, snapshot |
| `core/src/chreisplus/cli.py` | `chreisplus saison --instance <path>` |
| `core/src/chreisplus/runner.py` | Sync after a successful Quellen sync and before fetch; fail closed |
| `core/web/src/lib/theme/saison-snapshot.ts` | Read `state/saison.json`; invalid → `null` |
| `core/web/src/lib/theme/load-theme.ts` | Apply a valid snapshot season; colors stay from `theme.yml` |
| `docs/deploy/rebuild-site.sh` | Call `chreisplus saison` after `quellen-aktiv` and before `npm run build` |

`stage-release.sh` needs no new command: `chreisplus run` already performs the sync.

## 5. PocketBase collection `saison`

Admin-only: `listRule`, `viewRule`, `createRule`, `updateRule`, `deleteRule` all `null`. Stock Admin UI only. PocketBase stays pinned to **v0.40.2**.

| Field | Type | Notes |
|-------|------|--------|
| `hinweis` | text, max 500 | First field. Always the exact caution in §5.1 |
| `instance` | text, required | `instance_dir.name` (production tree is `…/instance` → `"instance"`) |
| `saison` | select, required, `maxSelect: 1` | Values exactly `fruehling`, `sommer`, `herbst`, `winter` |
| `created`, `updated` | autodate | `onCreate` / `onUpdate` as in the `quellen` migration |

Unique index on `instance` named `idx_saison_instance`.

Python uses `PB_API_TOKEN` and optional `PB_URL` (default `http://127.0.0.1:8090`). Collection name `saison` (optional override `PB_SAISON_COLLECTION`). Do **not** send this HTTP through `adapters/http.py`.

### 5.1 Caution

Exact `hinweis` value, German, frozen by `onRecordCreate` and `onRecordUpdate` (inlined in the hook; PocketBase JSVM does not close over file-level consts):

```
Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.
```

Admins cannot keep an edit to `hinweis`. The list shows `instance` and `saison`.

### 5.2 Rebuild hook

`onRecordAfterUpdateSuccess` for `saison`: if `original()` exists and `original().getString("saison")` differs from the saved `saison`, POST `QUELLEN_REBUILD_URL`.

- Env unset or blank: do not POST. The save still succeeds. The site waits for the next publish.
- Optional `QUELLEN_REBUILD_TOKEN`: send `Authorization: Bearer <token>` when set.
- Body: JSON `{"reason":"saison","instance":"<instance>","saison":"<saison>"}`. No palette payloads.
- Create does not POST.
- A save that leaves `saison` unchanged does not POST.
- HTTP errors are swallowed. The season is already saved.
- The hook does not serialise rebuilds. `rebuild-site.sh` already does (lock + one follow-up run).

## 6. Sync

`instance` key is `Path(instance_dir).name`.

**Sync** (`sync_saison`):

1. If `PB_API_TOKEN` is missing or blank: do not call HTTP. Unless `dry_run`, delete `{instance}/state/saison.json` when it exists. Return ok.
2. If the token is set: list with filter `instance = "{name}"` (escape `"` and `\` in the value).
   - More than one row → failure.
   - Zero rows → read `active_season` from `{instance}/theme.yml`. It must be one of the four keys. POST create with `instance` and `saison` only. Omit `hinweis` (the create hook fills it). Then treat that value as the live season.
   - One row → use its `saison`. Never PATCH the row.
3. The live value must be one of the four keys. Otherwise failure.
4. Unless `dry_run`, write the snapshot. On failure, do not write and do not delete an existing snapshot.
5. Token set and any HTTP/network error, or `theme.yml` missing/invalid when a create is required: failure. Do not write the snapshot.

Snapshot path: `{instance}/state/saison.json`.

```json
{
  "instance": "beispiel-stadt",
  "saison": "sommer"
}
```

CLI: `uv run --project core chreisplus saison --instance <path>` runs sync (not dry-run) and exits `0` or `1`.

### 6.1 Runner

After Quellen sync has succeeded, and before any adapter fetch:

- Call saison sync (honor `--dry-run`: no snapshot write, no snapshot delete).
- On failure: do not fetch; every YAML source `status=skipped`, `skip_reason=pocketbase unavailable`; write the run report; **exit 1**. Leave any existing `state/saison.json` unchanged.

### 6.2 Theme load

`loadTheme` still validates `theme.yml` first. Missing or invalid `theme.yml` → existing monochrome fallback. Ignore the snapshot in that case.

When `theme.yml` is valid, `loadSaisonSnapshot` may replace `active_season`:

- File missing → `null` → keep `theme.yml` `active_season`.
- JSON parse error, non-object, missing `instance`, empty `instance`, `instance` not equal to the directory name, or `saison` not one of the four keys → `null`. Do not throw. Do not monochrome-fallback.
- Valid file → build the snapshot with `theme.seasons[saison].types`. Neutrals, brand, and assets stay from `theme.yml`.

`beispiel-stadt` has no `state/saison.json` in git, so CI stays on Herbst (`#F1471D` / `#305C13` / `#F9A70D`).

## 7. Rebuild

`docs/deploy/rebuild-site.sh` already refuses to run without `PB_API_TOKEN`, syncs Quellen, builds, and switches `current/` only after success.

Add `chreisplus saison --instance "$STAGED/instance"` immediately after `chreisplus quellen-aktiv` and before `npm ci` / `npm run build`. A non-zero exit stops the script before `ln -sfn`. The live site stays on the previous release.

No new webhook. The existing localhost receiver for `QUELLEN_REBUILD_URL` starts this same script.

## 8. Error handling

| Situation | Behaviour |
|---|---|
| No `PB_API_TOKEN` | No HTTP. Delete leftover `state/saison.json` (unless `--dry-run`). `loadTheme` uses `theme.yml` |
| Token set, PB down, pipeline | No fetch; snapshot unchanged; exit 1 |
| Token set, PB down, rebuild-only | Script exits before `ln -sfn` |
| Rebuild URL unset | Season saves; no POST; site waits for a manual publish |
| Overlapping saves | Existing rebuild lock + one follow-up run |
| No row yet | Sync creates from `theme.yml` `active_season`. Any create, including a row an admin adds by hand, does not rebuild; the site picks it up on the next publish |
| `saison` outside the four keys | Sync fails; snapshot unchanged; no publish |
| Invalid or mismatched snapshot at build | Keep `theme.yml` `active_season` |
| `--dry-run` | No snapshot write and no snapshot delete |

## 9. Testing

Offline. Fake HTTP opener. CI must not require PocketBase or a rebuild.

**Python**

- No row: POST create body is `instance` + `saison` from `theme.yml`, and no `hinweis`. Second sync does not PATCH after Admin set a different season. Snapshot has the PocketBase value.
- No token: no HTTP; an existing `state/saison.json` is removed; exit 0.
- `--dry-run` with no token: snapshot file left in place.
- Token set, PB down: snapshot bytes unchanged; exit 1; runner does not fetch.
- Stored value outside the four keys: no snapshot write; exit 1.
- Missing `theme.yml` when a create is required: exit 1.

**Web**

- Valid snapshot `sommer`: `loadTheme` reports `sommer` and the Sommer fills from `theme.yml`.
- Missing snapshot: `beispiel-stadt` stays Herbst.
- Invalid JSON, unknown `saison`, or `instance` not equal to the directory name: `active_season` from `theme.yml`, and the theme source stays `instance` (not monochrome).

**PocketBase**

- Migration source: collection `saison`, null rules, unique index name, select values and `maxSelect: 1`, `hinweis` first and max 500, autodate `created`/`updated`.
- Hook source: exact caution string; POST `QUELLEN_REBUILD_URL` / `QUELLEN_REBUILD_TOKEN` only when `saison` changed; body `reason` is `saison`; create does not POST.

**Deploy script**

- `rebuild-site.sh` contains `chreisplus saison` after `quellen-aktiv` and before `npm ci`.

**Docs**

- `core/pocketbase/README.md`: collection, caution, same rebuild URL, seeding does not rebuild, unset URL still saves.
- Root `README.md` deployment paragraph: a season change starts the same `rebuild-site.sh` as a Quellen `aktiv` toggle.
- `docs/ARCHITEKTUR.md`: PocketBase holds the live season; `state/saison.json` is what the build reads.

Operator smoke (not part of `pytest` / `npm test`): set Sommer → wait for rebuild → public type colors match the Sommer row in `theme.yml` → set Herbst → colors match Herbst again.

## 10. Out of scope reminders

Hex editing, logo and font uploads, a public season control, rewriting `theme.yml`, and any rebuild path other than `docs/deploy/rebuild-site.sh`.
