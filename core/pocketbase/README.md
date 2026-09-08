# PocketBase for Meldungen and Abos

This directory contains PocketBase migrations and hooks for Block 3
`meldungen` and Block 4 `abos`. PocketBase is pinned to **v0.40.2**.

The `einzelerfassung` value is reserved in the meldungen schema, but its
public UI is deferred.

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

`abos` fields:

- identity: `email` (stored trimmed and lower-cased by the typed server client),
  `filter_pfad`, `filter_version`, `frequenz`
- lifecycle: `bestaetigt_am`, `letzte_pruefung_am`, `letzter_versand_am`,
  `naechster_lauf_am`
- rolling state: `hard_bounces`, `letzter_versand_schluessel`,
  `letzter_hard_bounce_schluessel`, `versand_lease_token`, `versand_lease_bis`,
  `ersetzt_abo_id`

`filter_version` is locked to integer `1` in the schema (`min: 1`, `max: 1`).

PocketBase number fields treat `required: true` as “must be non-zero”, so
`hard_bounces` deliberately omits that option. The typed server client always
sends `hard_bounces: 0` on create; zero is the required initial contract value.

Indexes:

- unique exact row: `(lower(email), filter_version, filter_pfad, frequenz)`
- pending cleanup: `(bestaetigt_am, created)`
- due scan: `(bestaetigt_am, naechster_lauf_am)`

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
