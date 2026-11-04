# chreisplus

Directory of sociocultural meeting places, activities, and resources. The reusable code is `core/` (Python harvest plus an Astro site). A city is a directory of YAML and JSON, not a fork. `core/beispiel-stadt/` is an offline example. `instance-zuerich/` is the Zürich deployment.

Product behaviour lives in the [technical concept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406). How the pieces fit: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md).

## Requirements

- Python ≥ 3.12
- [uv](https://docs.astral.sh/uv/)
- Node.js 24 (see `engines` in `core/web/package.json`) and npm

No database, mail server, or PocketBase is required to build and browse the example.

## Run the example

From a clone of this repository:

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
HOST=127.0.0.1 PORT=4321 CHREISPLUS_INSTANCE=../beispiel-stadt npm run preview:node
```

Open <http://127.0.0.1:4321/de/>.

`CHREISPLUS_INSTANCE` is required. There is no default. Paths are relative to `core/web` when you run npm there. `--force` crawls every source; the example sources are files under `core/fixtures/`, so this does not call the network.

`npm run dev` serves the same instance while you edit the site (`CHREISPLUS_INSTANCE=../beispiel-stadt npm run dev`). Search, sitemap, and exports exist only after `npm run build`.

## Your own city

Copy `core/beispiel-stadt/` and point both commands at the copy:

```bash
uv run --project core chreisplus run --instance /path/to/your-instance --force
```

```bash
CHREISPLUS_INSTANCE=/path/to/your-instance npm run build
```

An instance needs `quellen/*.yml`, `kategorien.yml`, `theme.yml`, and `geo/quartiere.geojson`. The pipeline writes one JSON file per entry under `data/` and a report at `state/run-report.json`.

Zürich is `instance-zuerich`. Its sources are live feeds, so a run needs network access. Do not commit harvested `data/` from a machine that is not the publisher.

## Reports and mail (optional)

Public forms, source on/off, season colours, and mail subscriptions talk to PocketBase **v0.40.2** on `127.0.0.1:8090`. Install, migrations, and the superuser token: [`core/pocketbase/README.md`](core/pocketbase/README.md). Without it, the example site still builds. Form relays and the daily mail batch do not.

Web build, preview, and the accessibility inventory: [`core/web/README.md`](core/web/README.md).

## Production

The site is served from your own server with Caddy in front of static files and a Node process. CI only runs tests and does not publish an artifact. There is no hosted-pages pipeline in this repo.

Publish with [`docs/deploy/stage-release.sh`](docs/deploy/stage-release.sh). It stages `releases/<stamp>/` from a complete prior instance snapshot (first deploy can seed `instance-zuerich`), runs the harvest and `npm run build` there, then switches the `current` symlink. Do not build through `current/`.

Server prerequisites beyond the local ones: Caddy, `rsync`, systemd. DNS must point at the host so Caddy can obtain a certificate for the hostname in the Caddyfile. Copy [`docs/deploy/caddy-node.example.caddyfile`](docs/deploy/caddy-node.example.caddyfile), replace `example.org`, and keep security headers in that file. Set `CHREISPLUS_SITE` in the script to the same HTTPS origin. `PB_API_TOKEN` is required; the script refuses to run without it. Host scripts use `PB_HOST_URL` (default `http://127.0.0.1:8090`), not a Docker DNS name.

### Internal probe

After a harvest, `{instance}/state/run-report.json` has one entry per source (`status`, `new`, `changed`, `removed`, `errors`). `"duration"` in that file is the pipeline time in seconds. The diagnostics page shows the same report. HTTP Auth comes later: uncomment `basic_auth` in the Caddyfile after `caddy hash-password`.

When `PB_API_TOKEN` is set, harvest runs are written to `quellen_laeufe`. Failures mail `PIPELINE_ALERT_EMAIL` (default `info@chreisplus.ch`) when the harvest process has the same `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` as Node. `CHREISPLUS_SITE` must be set on that process too (public links). Do not source Node's env file into the host harvest: it may set a Docker DNS `PB_URL`.

Caddy sends `X-Forwarded-Proto` and `X-Forwarded-Host` to Node. Astro checks form `Origin` against `security.allowedDomains`, filled from `CHREISPLUS_SITE`. Caddy also overwrites `X-Forwarded-For` with `{remote_host}` on form routes so clients cannot spoof the rate-limit address.

`CHREISPLUS_BASE` is fixed at build time. The Node process reads `import.meta.env.BASE_URL`. Set the same value (`/` or `/portal/`) in the Node and batch units, and match the Caddy path matchers.

Turning a source `aktiv` off or on runs [`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh), which calls `chreisplus quellen-aktiv` and rebuilds. If `QUELLEN_REBUILD_URL` is missing, the toggle stays saved and `rebuild_status` is `fehlgeschlagen`. The site uses one palette in `theme.yml`. The PocketBase `saison` collection can still request that same rebuild; it no longer changes colours.

`POST /de/hervorheben/senden/` accepts a tip on a detail page and writes a row in `hervorhebungen`. A public tip does not start a rebuild. A status change to `fixiert` or `gesperrt`, or back, starts the rebuild with [`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh). That can take several minutes. Until the new release is live, the previous version stays visible. `chreisplus quellen-aktiv` also writes `state/hervorhebungen.json`. Without `QUELLEN_REBUILD_URL` the status stays saved, and no rebuild starts.

The daily mail batch is `npm run abo:batch` from the activated `current/core/web`, after the symlink switch. There is no exactly-once delivery. An SMTP failure leaves the comparison boundaries unchanged, so the next run retries. `atLeastOnceRisk` counts SMTP success followed by `PersistenceError` in the same batch run. Exit `0` is success; exit `1` is a bad configuration or a failed batch. Details: [`core/web/README.md`](core/web/README.md).

Bounce mail is read over IMAP. **UIDPLUS** deletes processed final DSNs from `INBOX` by UID. Unparseable DSN bodies are moved to a `Quarantine` mailbox and are not stored in PocketBase.

Node environment for the relay (names only; values stay on the server): `CHREISPLUS_SITE`, `CHREISPLUS_INSTANCE`, `CHREISPLUS_SCHEMAS`, `PB_API_TOKEN`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `MODERATION_EMAIL`, `MELDUNG_RATE_LIMIT_SALT`. Subscriptions add `ABO_HMAC_CURRENT_KID`, `ABO_HMAC_CURRENT_SECRET` (at least 32 bytes), `ABO_RATE_LIMIT_SALT`, `ABO_BOUNCE_LOCAL`, `ABO_BOUNCE_DOMAIN`, `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS`, and `IMAP_TLS=true`. The systemd unit in the example Caddyfile lists them.

## License

Code is [Apache License 2.0](./LICENSE). Published data (GeoJSON, ICS, JSON-LD) is [CC BY-SA 4.0](./DATA-LICENSE.md).
