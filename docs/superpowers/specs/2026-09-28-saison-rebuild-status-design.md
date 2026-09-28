# chreisplus — Saison rebuild status

Date: 2026-09-28  
Status: draft for review  
Amends: `docs/superpowers/specs/2026-09-28-saison-theme-select-design.md` (a season save still starts `docs/deploy/rebuild-site.sh`; the `saison` row now records whether that request was accepted)

This spec is the implementation contract for showing, on the admin `saison` row, whether a season change started a rebuild. The public site stays a static build. Colors still come from `theme.yml` via `state/saison.json` written by `chreisplus saison` during `docs/deploy/rebuild-site.sh`.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not add hosted services beyond the existing PocketBase.

---

## 1. Goal

An admin changes `saison`. The value saves. The same row then shows whether PocketBase accepted the rebuild request.

- `rebuild_status` `gestartet` means the POST to `QUELLEN_REBUILD_URL` returned a status from 200 through 299. The public site changes only after `rebuild-site.sh` finishes and the symlink flips.
- `rebuild_status` `fehlgeschlagen` means the URL is missing, the POST timed out, the network failed, or the HTTP status was outside 2xx. `rebuild_hinweis` says why. PocketBase logs the same failure.
- Creating a row still does not POST a rebuild.

Success is the source checks in §7. CI does not run PocketBase or a site rebuild.

## 2. Non-goals

- Painting the new season without a rebuild
- Changing `docs/deploy/rebuild-site.sh`, `loadTheme`, or `chreisplus saison`
- Changing the Quellen or Hervorhebungen hooks
- A row whose `instance` is not the server directory name `instance`. That rebuild still syncs the directory name and can publish another row’s season
- Custom admin UI outside stock PocketBase Admin

## 3. Decisions

| Topic | Choice |
|---|---|
| Where the outcome shows | Two new fields on the existing `saison` row |
| Started | HTTP 200–299 |
| Failed | Missing URL, timeout, network error, or any other HTTP status |
| Second save | Writes only the status fields. An unchanged `saison` does not POST |
| Create | Does not POST. The create hook does not write the two new fields |
| Migration | New file. Do not edit `1790583780_saison.js` |
| Compose | Pass `QUELLEN_REBUILD_URL` and `QUELLEN_REBUILD_TOKEN` through from the host. An empty URL stays empty |
| Other PocketBase processes | Still need those variables in their own environment |

## 4. Data flow

```
Admin changes saison
    → save succeeds
    → onRecordAfterUpdateSuccess sees saison changed
    → POST QUELLEN_REBUILD_URL (same body, bearer token, 30s timeout)
    → second save sets rebuild_status and rebuild_hinweis
    → that save sees an unchanged saison and does not POST
```

`gestartet` is the receiver’s acceptance, not a finished site build. The existing `hinweis` caution stays the warning that the rebuild can take minutes.

## 5. Collection fields

Add `core/pocketbase/pb_migrations/1790668800_saison_rebuild_status.js`. It loads collection `saison` and appends two fields after `saison` and before `created`. Rules stay `null`. The unique index stays.

| Field | Type | Notes |
|---|---|---|
| `rebuild_status` | select, `maxSelect: 1`, not required | Values exactly `gestartet`, `fehlgeschlagen` |
| `rebuild_hinweis` | text, `max: 500`, not required | Failure or started sentence |

Both stay visible in the admin list. The down migration removes only these two fields.

### 5.1 Copy

These strings are exact. The failure prefix is `Neuaufbau nicht gestartet: `.

| Outcome | `rebuild_status` | `rebuild_hinweis` |
|---|---|---|
| 2xx | `gestartet` | `Neuaufbau wurde angefordert. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.` |
| URL missing or blank | `fehlgeschlagen` | `Neuaufbau nicht gestartet: QUELLEN_REBUILD_URL ist nicht gesetzt.` |
| Other HTTP status | `fehlgeschlagen` | `Neuaufbau nicht gestartet: HTTP <statusCode>` |
| Thrown timeout or network error | `fehlgeschlagen` | `Neuaufbau nicht gestartet: ` plus the error text |

For the last two rows, if the full string is longer than 500 characters, keep the start of the string and drop the tail so the stored value is 500 characters.

The existing `hinweis` caution is unchanged:

```
Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.
```

## 6. Hook

Edit `core/pocketbase/pb_hooks/saison.pb.js` only.

`onRecordCreate` and `onRecordUpdate` still set only `hinweis`, then `e.next()`. They do not set or clear `rebuild_status` or `rebuild_hinweis`.

`onRecordAfterUpdateSuccess`:

1. Read `original()` the same way as today. `saison` changed only when `original()` exists and `original().getString("saison")` differs from the saved value. Call `e.next()`. If `saison` did not change, return before reading the URL and before `$http.send`.
2. Choose the outcome. A missing or blank `QUELLEN_REBUILD_URL` is the URL-missing failure, and the hook does not call `$http.send`. Otherwise POST the existing JSON body (`reason` `saison`, `instance`, `saison`), with `Authorization: Bearer <QUELLEN_REBUILD_TOKEN>` when that variable is non-blank, and `timeout: 30`. `$http.send` throws on timeout or network failure. A returned response uses `statusCode`. Status 200 through 299 is the started sentence. Any other status is `HTTP <statusCode>`. A thrown error is the error text.
3. Reload the row with `findRecordById`. If its `saison` no longer equals the value on this hook's record, log and return without saving. Otherwise set both fields on the reloaded record and save that record once with `e.app.save`. Do not save the in-memory record from the first update. PocketBase will run the update hooks again. Step 1 must return before `$http.send` on that second pass.
4. Log every failure with `$app.logger().error`, including a failure of the status save and a skipped save after a newer season change. The season value from the first save stays saved when the status save fails. A season saved while the rebuild request was still open stays saved.

## 7. Configuration and docs

`core/pocketbase/docker-compose.yml` sets:

```yaml
environment:
  QUELLEN_REBUILD_URL: ${QUELLEN_REBUILD_URL:-}
  QUELLEN_REBUILD_TOKEN: ${QUELLEN_REBUILD_TOKEN:-}
```

`core/pocketbase/README.md` names the two fields, the copy in §5.1, and that a missing URL saves the season and sets `rebuild_status` to `fehlgeschlagen`.

The root `README.md` season paragraph states the same missing-URL outcome.

## 8. Testing

Offline source checks. No PocketBase process and no `rebuild-site.sh` run.

- New migration source: both field names, select values `gestartet` and `fehlgeschlagen`, `maxSelect: 1`, `rebuild_hinweis` max 500, both fields after `saison` and before `created`, down migration removes only those fields.
- Hook source: the three exact sentences from §5.1 (`gestartet`, URL missing, and the `Neuaufbau nicht gestartet: ` prefix), a `statusCode` check, `$app.logger().error`, and a return on unchanged `saison` before `$http.send`. Create still has no `$http.send`.
- `docker-compose.yml` contains both `${QUELLEN_REBUILD_URL:-}` and `${QUELLEN_REBUILD_TOKEN:-}`.
- README source: a missing URL is described as `fehlgeschlagen` on the season row.

## 9. Out of scope

`rebuild-site.sh`, `loadTheme`, `chreisplus saison`, the Quellen hook, the Hervorhebungen hook, and a mismatched `instance` value.
