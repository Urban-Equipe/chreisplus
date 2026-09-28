# PocketBase for Meldungen and Abos

This directory contains PocketBase migrations and hooks for Block 3
`meldungen` and Block 4 `abos`. PocketBase is pinned to **v0.40.2**.

The `einzelerfassung` value is reserved in the meldungen schema, but its
public UI is deferred.

Public `typ` values that the relay accepts are `korrektur`, `quelle`, and
`organisation`. `organisation` is a self-registration request (name, website,
contact person, optional description, two consent booleans). Confirming it
does not create Quellregister YAML; an operator adds that by hand. Operators
must run this additive migration against local PocketBase 0.40.2 and confirm
`typ` includes `organisation` before first production deploy.

## Download and run locally

Download the official binary for your platform:

- macOS arm64:
  <https://github.com/pocketbase/pocketbase/releases/download/v0.40.2/pocketbase_0.40.2_darwin_arm64.zip>
- Linux amd64:
  <https://github.com/pocketbase/pocketbase/releases/download/v0.40.2/pocketbase_0.40.2_linux_amd64.zip>
- Other platforms:
  <https://github.com/pocketbase/pocketbase/releases/tag/v0.40.2>

From this directory, extract or copy the binary as `./pocketbase`, then run:

```sh
./pocketbase serve --http=127.0.0.1:8090 --dir=pb_data --hooksDir=pb_hooks --migrationsDir=pb_migrations
```

The migration creates `meldungen` with admin-only rules, including
`createRule: null`; the public API cannot create or read records. The relay
must authenticate as a superuser.

The `abos` migration creates the admin-only subscription store for Block 4.
Every API rule is `null`; browser code never calls PocketBase directly. The
Astro relay and batch command use the same superuser token as Meldungen.

## Quellen on/off (`quellen`)

Admin-only collection of harvested sources. The Python pipeline upserts a row
per YAML file (`instance` + `source_id`) and never overwrites `aktiv`. Toggle
`aktiv` in Admin to pause crawls and hide that source from the next site
rebuild. Off rows stay in the list so they can be turned on again.

The first field, `hinweis`, is always:

Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.

Set `QUELLEN_REBUILD_URL` (and optional `QUELLEN_REBUILD_TOKEN`) on the
PocketBase process so an `aktiv` change POSTs a localhost rebuild. The
receiver must start [`docs/deploy/rebuild-site.sh`](../../docs/deploy/rebuild-site.sh)
(no `chreisplus run`, no `--force`). Bind that endpoint to localhost.

If `QUELLEN_REBUILD_URL` is unset, the toggle still saves; crawls stop on the
next pipeline run; the public site waits for a manual publish.

Host harvest and rebuild scripts (`docs/deploy/stage-release.sh`,
`docs/deploy/rebuild-site.sh`) require `PB_API_TOKEN` and always set
`PB_URL` from `PB_HOST_URL` (default `http://127.0.0.1:8090`). The crawler
runs on the host, not inside Compose — do not pass the Node container's
Docker DNS `PB_URL` into those scripts. Override only with `PB_HOST_URL` if
PocketBase is not on loopback. Library code still defaults to
`http://127.0.0.1:8090` when `PB_URL` is unset.

`chreisplus quellen-aktiv --instance <path>` (or a pipeline run with the
token) upserts one row per YAML source and never overwrites `aktiv`. After
a successful sync, Admin → Collections → `quellen` lists `name`,
`organisation`, and `aktiv`.

Local create smoke (disposable `pb_data` only; not part of `npm test`):

```sh
./scripts/pb-quellen-smoke.sh
```

Or with PocketBase already running and `PB_API_TOKEN` set:

```sh
curl -fsS \
  -H "Authorization: $PB_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "source_id": "orte",
    "instance": "beispiel-stadt",
    "name": "Test Orte",
    "organisation": "Test Org",
    "aktiv": true
  }' \
  http://127.0.0.1:8090/api/collections/quellen/records
```

Confirm `hinweis` is the frozen caution and `aktiv` is true. A second POST
with the same `instance` + `source_id` must fail unique. PATCH `name` must
not flip `aktiv`.

Operator smoke (disposable data only): turn `aktiv` off → wait for rebuild →
public detail URL gone from HTML, search, and exports → turn on → URL back.
JSON files under `data/` stay on disk.

## Season (`saison`)

Admin-only collection with one row per instance directory name. The select
`saison` is `fruehling`, `sommer`, `herbst`, or `winter`. Colors stay in
`theme.yml`. The first sync creates the row from `active_season` and never
overwrites `saison` after that. Creating a row does not rebuild.
Restart PocketBase so migration `1790583780_saison.js` applies before the next pipeline run or rebuild.

The first field, `hinweis`, is always:

Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.

Changing `saison` POSTs the same `QUELLEN_REBUILD_URL` (and optional
`QUELLEN_REBUILD_TOKEN`) as a Quellen `aktiv` toggle. The receiver runs
[`docs/deploy/rebuild-site.sh`](../../docs/deploy/rebuild-site.sh), which
runs `chreisplus saison` and then the site build. Until the new release is
live, the previous site stays visible.

After a season change, `rebuild_status` is `gestartet` when the rebuild POST
returns 2xx, and `fehlgeschlagen` otherwise. `rebuild_hinweis` is
`Neuaufbau wurde angefordert. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.`
when it started, and
`Neuaufbau nicht gestartet: QUELLEN_REBUILD_URL ist nicht gesetzt.`
when `QUELLEN_REBUILD_URL` is missing. The season still saves. The build reads
`state/saison.json`. Without `PB_API_TOKEN`, that file is removed and
`theme.yml` `active_season` is used.

Operator smoke (not part of `pytest` / `npm test`): restart PocketBase,
confirm the migration added `rebuild_status` and `rebuild_hinweis`, then
change the season once with `QUELLEN_REBUILD_URL` unset and once with it set,
and confirm one status write per change. Set Sommer, wait for the rebuild,
confirm the public type colors match the Sommer row in `theme.yml`, set
Herbst, and confirm the colors match Herbst again. For Docker Compose, put
`QUELLEN_REBUILD_URL` and `QUELLEN_REBUILD_TOKEN` in the shell or
`core/pocketbase/.env` before `docker compose up -d`, and recreate the
container after those variables change.

`abos` fields:

- identity: `email` (stored trimmed and lower-cased by the typed server client),
  `filter_pfad`, `filter_version`, `frequenz`
- lifecycle: `bestaetigt_am`, `letzte_pruefung_am`, `letzter_versand_am`,
  `naechster_lauf_am`
- rolling state: `hard_bounces`, `letzter_versand_schluessel`,
  `letzter_hard_bounce_schluessel`, `versand_lease_token`, `versand_lease_bis`,
  `ersetzt_abo_id`
- timestamps: explicit system `created` and `updated` autodate fields (required
  in PocketBase 0.40.2 JS migrations — they are not implicit)

`filter_version` is locked to integer `1` in the schema (`min: 1`, `max: 1`).

PocketBase number fields treat `required: true` as “must be non-zero”, so
`hard_bounces` deliberately omits that option. The typed server client always
sends `hard_bounces: 0` on create; zero is the required initial contract value.

Indexes:

- unique exact row: `(lower(email), filter_version, filter_pfad, frequenz)`
- pending cleanup: `(bestaetigt_am, created)`
- due scan: `(bestaetigt_am, naechster_lauf_am)`

The `quellen_laeufe` migration creates an admin-only pipeline run log: every
API rule is `null`, rows store run metadata only (never entity documents such
as titles or descriptions), and the `quellen_laeufe.pb.js` hook prunes rows
whose `gelaufen_am` is older than 90 days on a daily cron. The Python pipeline
writes records with `PB_API_TOKEN` (and optional `PB_URL`); when the token is
unset, logging is skipped silently.

Digest workers acquire and release a short-lived lease through the custom
superuser route `POST /api/chreisplus/abos/{id}/lease`. Acquire/release run
inside `app.runInTransaction`; the handler stores the boolean response in an
outer local because PocketBase 0.40.2 transactions return void. Stale leases
recover when `versand_lease_bis` is missing, unparseable, or in the past.

PocketBase boolean fields are always non-null and default to `false`.
`priorisiert` therefore deliberately does not use PocketBase's `required`
option: for a boolean, that option means “must be true” and would reject the
required initial value `false`. The `status` default is applied by the create
hook because select fields do not support custom schema defaults.

## Highlights (`hervorhebungen`)

Admin-only collection. Public API rules stay `null`. In PocketBase Admin, set
`status` to `fixiert` or `gesperrt` to pin or block an entry. `gueltig_bis` is
optional on a pin. `notiz` stays in Admin and is omitted from
`state/hervorhebungen.json`.

`hervorhebungen.pb.js` POSTs the same `QUELLEN_REBUILD_URL` (optional
`QUELLEN_REBUILD_TOKEN`) as a Quellen `aktiv` change when a row is created
with status `fixiert` or `gesperrt`, or when an update changes `status` to
either value or back. A public tip keeps status `tipp` and does not rebuild.
Editing only `notiz`, `gueltig_bis`, or `anzahl_tipps` does not rebuild.

`chreisplus quellen-aktiv` refreshes `state/hervorhebungen.json` on that
rebuild. A tip that already has `sichtbar_ab` is not stamped again.

That rebuild is
[`docs/deploy/rebuild-site.sh`](../../docs/deploy/rebuild-site.sh), the same
script as a Quellen `aktiv` change. It can take several minutes. Until the new
release is live, the previous site stays visible. If `QUELLEN_REBUILD_URL` is
unset, the status still saves and nothing is posted.

## Superuser and relay token

Create or update a local superuser:

```sh
./pocketbase superuser upsert admin@example.test 'replace-with-a-long-password' --dir=pb_data
```

Open <http://127.0.0.1:8090/_/>, then:

1. Open `Collections` → `_superusers`.
2. Select the relay superuser and choose `Impersonate`.
3. Choose a suitably long custom duration and copy the generated static token.
4. Store it only in the relay environment:

```sh
export PB_API_TOKEN='paste-generated-superuser-token'
```

PocketBase calls this an API key pattern, but the value is a non-renewable
superuser impersonation token. It bypasses all collection rules, so never
expose it to browser code or commit it.

## Local API smoke

With PocketBase running and `PB_API_TOKEN` set:

```sh
curl -fsS \
  -H "Authorization: $PB_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "typ": "quelle",
    "quelle_url": "https://example.org/source",
    "eingegangen_am": "2026-09-07T13:00:00.000Z"
  }' \
  http://127.0.0.1:8090/api/collections/meldungen/records
```

Confirm in the Admin UI that `status` is `eingereicht` and `priorisiert` is
false. Then verify anonymous creation is blocked (HTTP 403):

```sh
curl -i \
  -H "Content-Type: application/json" \
  -d '{"typ":"quelle","quelle_url":"https://example.org/blocked","eingegangen_am":"2026-09-07T13:00:00.000Z"}' \
  http://127.0.0.1:8090/api/collections/meldungen/records
```

With the same superuser token, create a pending Abo and confirm anonymous
access is blocked:

```sh
curl -fsS \
  -H "Authorization: $PB_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "subscriber@example.org",
    "filter_pfad": "/aktivitaet/",
    "filter_version": 1,
    "frequenz": "woechentlich",
    "hard_bounces": 0
  }' \
  http://127.0.0.1:8090/api/collections/abos/records

curl -i \
  -H "Content-Type: application/json" \
  -d '{
    "email": "blocked@example.org",
    "filter_pfad": "/",
    "filter_version": 1,
    "frequenz": "monatlich",
    "hard_bounces": 0
  }' \
  http://127.0.0.1:8090/api/collections/abos/records
```

Delete the exact row by id only (replace `ABO_ID`):

```sh
curl -fsS -X DELETE \
  -H "Authorization: $PB_API_TOKEN" \
  http://127.0.0.1:8090/api/collections/abos/records/ABO_ID
```

## Abo datetime-filter smoke (PocketBase 0.40.2)

The batch client formats datetimes for PocketBase list filters with a **space**
separator, not RFC3339 `T`. PocketBase 0.40.2 stores UTC with trailing `Z`.
Use the same shape in manual filter smoke:

```sh
# Pending cleanup window (unconfirmed, created before cutoff)
curl -fsS -G \
  -H "Authorization: $PB_API_TOKEN" \
  --data-urlencode 'filter=bestaetigt_am = null && created < "2026-09-01 07:00:00.000Z"' \
  --data-urlencode 'sort=created,id' \
  http://127.0.0.1:8090/api/collections/abos/records

# Due confirmed Abos (naechster_lauf_am at or before now)
curl -fsS -G \
  -H "Authorization: $PB_API_TOKEN" \
  --data-urlencode 'filter=bestaetigt_am != null && naechster_lauf_am <= "2026-09-08 07:00:00.000Z"' \
  --data-urlencode 'sort=naechster_lauf_am,id' \
  http://127.0.0.1:8090/api/collections/abos/records
```

Filters with `T` separators or zone offsets are rejected by the typed client.
Replace the cutoff instants with values appropriate to your disposable test data.

Run the disposable integration smoke (requires the local `./pocketbase`
binary; not part of `npm test`):

```sh
./scripts/pb-abos-smoke.sh
```

## Pre-release operator checks (Block 4 Abos)

Run these against **disposable** infrastructure only — never against production
PocketBase data or a live subscriber mailbox without an explicit maintenance plan.

1. **PocketBase abos hooks** — `./scripts/pb-abos-smoke.sh` on a temp data dir
   with PocketBase **v0.40.2**. Covers email normalization, pending/due filters,
   confirm idempotency, lease acquire mutual exclusion (worker B denied while
   worker A holds the lease), wrong-token renew/release denial, valid
   renew/release/reacquire, stale lease recovery, bounce mismatch/increment/
   duplicate/third-strike deletion, and grace reset.
2. **IMAP UIDPLUS** — verify the production bounce mailbox advertises **UIDPLUS**
   before enabling batch deletion. Without UIDPLUS the batch refuses to mutate
   the mailbox.
3. **IMAP MOVE** — confirm the provider can move malformed DSN bodies into the
   configured alternate mailbox folder (Infomaniak **MOVE** or equivalent).
4. **Bounce plus-addressing** — must be smoked before release on Infomaniak (or
   the production provider): send a single outbound digest to a test Abo and
   confirm the SMTP envelope return path accepts
   `ABO_BOUNCE_LOCAL+<compact-tag>@ABO_BOUNCE_DOMAIN` within provider length
   limits (see below).

## DSN mailbox (Infomaniak)

Infomaniak reports final delivery failures as e-mails to a dedicated mailbox —
there is no bounce webhook. Configure:

- a **TLS IMAP** account (`IMAP_TLS=true` in production) reachable at
  `IMAP_HOST` / `IMAP_PORT`
- **UIDPLUS** — required before the batch deletes processed final DSNs by UID
  from `INBOX` (Infomaniak provides UIDPLUS)
- **MOVE** (or an equivalent IMAP move operation) — unparseable DSN bodies go
  to a `Quarantine` mailbox folder; content is not copied into PocketBase
- a catch-all or dedicated address on `ABO_BOUNCE_DOMAIN` matching
  `ABO_BOUNCE_LOCAL@ABO_BOUNCE_DOMAIN` for signed envelope return paths

### Bounce local-part limits (`ABO_BOUNCE_LOCAL`)

Digest batches embed a compact authenticated bounce tag in the SMTP envelope
return path: `ABO_BOUNCE_LOCAL+<tag>@ABO_BOUNCE_DOMAIN`. The tag uses a fixed
96-bit truncated HMAC and a 64-bit delivery correlation hash; wire length does
not vary with Abo id beyond the 15-character PocketBase id already encoded in
the tag.

RFC 5321 limits enforced at composition time:

- local part (before `@`): **64 octets** maximum
- full reverse path / address: **254 octets** maximum

With the current compact `b1.*` tag format, the worst-case tag occupies **57
ASCII octets**, leaving **exactly six ASCII octets** for `ABO_BOUNCE_LOCAL`
before the `+` separator (`bounce` fits exactly). The relay validates
`ABO_BOUNCE_LOCAL` by **UTF-8 octet length**, not JavaScript string length, and
rejects non-ASCII characters. At startup, `readAboEnv()` fail-closes when
either the configured local/domain cannot fit a worst-case tag or
`ABO_BOUNCE_LOCAL` exceeds the computed maximum.

Infomaniak plus-addressing for the composed envelope return path must be smoked
before release; keep the local part at six ASCII bytes unless the tag format
changes. Do not reduce the bounce MAC below 96 bits to reclaim local-part space.

Processed final DSNs are deleted from `INBOX` by UID. Unconfirmed Abos older than
seven days are removed by the daily batch, not by a separate daemon.

To smoke the hooks, create three `korrektur` records with the same
`eintrag_id`, `kategorie: "nicht_mehr"`, and non-rejected status. Changing
`status` or `kategorie` in Admin recalculates `priorisiert` for that entry.
Changing `status` to `erledigt` or `abgelehnt` clears `kontakt`.

## Operator workflow (confirmed corrections)

There is no auto-apply from PocketBase into canonical JSON. After a moderator
reviews a Meldung in Admin:

1. Set `status` to `bestaetigt` or `abgelehnt`.
2. If the report is confirmed: hand-edit the canonical JSON file under the
   instance `data/` tree (for example
   `data/treffpunkte/<quelle>/<slug>.json`), set `manuell_bearbeitet: true`,
   then rebuild and publish the site as usual so the pipeline will not overwrite
   the correction on the next run.
3. Set `status` to `erledigt` for a completed correction, or leave it at
   `abgelehnt` for a rejection.

When `status` becomes `erledigt` or `abgelehnt`, the update hook clears
`kontakt` automatically. No separate manual step is required for the contact
email.

## Docker Compose

The compose file uses the pinned `ghcr.io/muchobien/pocketbase:0.40.2` image:

```sh
docker compose up -d
docker compose logs -f pocketbase
docker compose exec pocketbase \
  pocketbase superuser upsert admin@example.test 'replace-with-a-long-password' \
  --dir=/pb_data
```

`pb_data/` is a local runtime directory and is intentionally gitignored.
