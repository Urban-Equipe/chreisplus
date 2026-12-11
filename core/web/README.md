# chreisplus web (through Block 2.9)

Static Astro app. An instance is a directory of canonical JSON, the same object as `chreisplus run --instance PATH`.

### Reference layout components (Block 2.9)

English Astro component names replace the earlier German filenames:

| Component | Role |
|---|---|
| `Header.astro` | Site header, navigation, search disclosure |
| `LogoMark.astro` | Two-line logo image, or the text fallback `chreisplus` |
| `CategoryIconChip.astro` | Round category icon in the filter bar |
| `EntryCard.astro` | List/agenda card (replaces `EintragsKarte.astro`) |

**`Header` `activeType` contract.** List, map, agenda, and detail pages pass a single
filter or entity type (`aktivitaet`, `ressource`, `treffpunkt`) or `null` for mixed
hubs, search, and diagnosis. The logo is not tinted by type. Opening
a menu column does not change the logo.

**Portal type links.** Aktivitäten, Ressourcen, and Treffpunkte in the header
are overview links (Agenda, Liste, Karte). There is no category submenu.

**Touch targets.** Hub links, card category links, filter links/current states,
and Liste/Karte/Agenda view controls ship at least `2.75rem` (44 CSS px) tall on
mobile without horizontal overflow.

**Logo assets** (instance `theme.yml`, served via `themeAssetUrl`):

- `logo.svg` — standard mark, used in the header and footer
- `logo-paper.svg` — paper letters for a dark ground

`LogoMark` renders that file with `<img>`. If the file is missing, the fallback
is the single-line text `chreisplus`.

**Category icon chips.** Filter bars still use `CategoryIconChip`. Entry cards
do not. Icons are a CSS mask (`--category-icon-mask`); a missing icon shows a
neutral mark instead of a broken `<img>`.

**Card grid contract.** `.eintrags-liste` uses three columns from 64rem, two columns
from 40–64rem, and one column below 40rem. Each card has a 3:2 media window
(`object-fit: cover`); the image cascade ends in a type-coloured tint fallback for all
three entity types on cards (detail pages keep their existing rules).

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
npm ci
npm test
CHREISPLUS_INSTANCE=../beispiel-stadt npm run build
```

`CHREISPLUS_INSTANCE` is required. There is no default. Relative paths resolve against the current working directory (`core/web`).

### Accessibility checks

Install Chromium once, regenerate the example instance data, build, and start
the Node preview:

```bash
npx playwright install chromium
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
CHREISPLUS_INSTANCE=../beispiel-stadt CHREISPLUS_BUILD_TIME=2026-09-01T10:30:00+02:00 npm run build
HOST=127.0.0.1 PORT=4321 CHREISPLUS_INSTANCE=../beispiel-stadt CHREISPLUS_NOW=2026-09-01T10:30:00+02:00 npm run preview:node
```

Then run the axe inventory in another terminal:

```bash
cd core/web
A11Y_BASE_URL=http://127.0.0.1:4321 npm run test:a11y
```

The inventory fails on every axe violation tagged for WCAG 2 A/AA, 2.1 A/AA, or 2.2 AA.
A separate keyboard pass opens the Mail-Abo `<details>` disclosure on the filtered
list route, tabs through E-Mail, Frequenz-Radios, and submit, and checks
`:focus-visible` outlines. Tokenless Abo management routes stay in the inventory
without signed query parameters.

Routes:

- Start page: `/` and `/de/` (Node SSR)
- Diagnosis: `/diagnostics/`
- List hub: `/de/liste/` (the diagnosis **Seiten** link points here)
- Type lists: `/de/liste/<typ>/` (page 1); further pages `/de/liste/<typ>/2/`
- Filters (static HTML, no client JS): `/de/liste/<typ>/kategorie/<keys>/`, `/de/liste/quartier/<slug>/`, combinations in that order; mixed streams omit `<typ>`. Keys are `kategorien.yml` keys joined with `+` (sorted). Page 1 unnumbered.
- **Mail-Abo panel (filtered scope):** `/de/liste/aktivitaet/kategorie/food/` — includes the closing panel with the Mail form; on Karte and Agenda with the filter sentence the same panel opens as a popover from “Diese Auswahl abonnieren”. Valid token states are covered in unit tests, not the live inventory
- **Filter calendars (Node SSR):** `/de/kalender/filter/<filter_pfad>/` — one `text/calendar` per Aktivitäten scope (for example `/de/kalender/filter/aktivitaet/kategorie/spielen/kreis/4/`); other types answer 404. With `CHREISPLUS_SITE` set, the panel links them as `webcal://`
- Map hub: `/de/karte/`
- Map filters use the same suffixes as lists, for example `/de/karte/<typ>/kategorie/<keys>/` and `/de/karte/quartier/<slug>/`. Map routes are never paginated and therefore have no page-number suffix.
- List and map pages link to each other with the **Liste** / **Karte** toggle.
- Agenda: `/de/agenda/` shows the next seven days. Filtered agenda URLs use the same suffixes, plus the `zeit` tokens `/zeit/heute/`, `/zeit/wochenende/`, and `/zeit/woche/`; agenda routes are never paginated.
- Details: `/de/treffpunkt/<slug>/`, `/de/aktivitaet/<slug>/`, `/de/ressource/<slug>/` (stored `slug`, trailing slash)
- Search: `/de/suche/` (optional `?q=`). The Pagefind index is built at `npm run build` from detail pages only. `npm run dev` does not run Pagefind — use `npm run build` and `npm run preview` to test search. Self-hosted assets live under `/pagefind/`.
- **Mail-Abo tokenless states (no real tokens in inventory):** `/de/abo/bestaetigen/`, `/de/abo/verwalten/`, `/de/abo/beenden/`, `/de/abo/hinweis/` — invalid/expired privacy-neutral SSR without query tokens
- Exports: `/export/…` (no `/de/`, no trailing slash)

`CHREISPLUS_SITE` is an optional origin used for canonical/OG/JSON-LD/sitemap absolute URLs when set. The production build also maps it to Astro `security.allowedDomains` so form POSTs behind Caddy pass the CSRF origin check.

### Meldungs-Relay

`POST /de/meldung/senden/` läuft im Node-SSR-Prozess und benötigt folgende
Server-Umgebungsvariablen:

- `PB_API_TOKEN` — PocketBase-Token für Schreibzugriffe auf Meldungen
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` — SMTP-Verbindung
- `SMTP_FROM` — Absenderadresse der Moderationsmail
- `MODERATION_EMAIL` — Empfängeradresse der Moderationsmail
- `MELDUNG_RATE_LIMIT_SALT` — geheimer Salt für gehashte IP-Adressen; in
  Produktion zwingend erforderlich

Optional sind `PB_URL` (Standard `http://127.0.0.1:8090`) und `PB_COLLECTION`
(Standard `meldungen`). Die Admin-URL in Moderationsmails verwendet
`CHREISPLUS_SITE`; ohne diese Variable wird der Origin des POST-Requests
verwendet. Sämtliche Variablen sind ausschließlich serverseitig zu setzen und
dürfen nicht als `PUBLIC_*` an den Browser ausgeliefert werden.

### Tipp-Relay

`POST /de/hervorheben/senden/` läuft im selben Node-SSR-Prozess. Der Browser
spricht nicht mit PocketBase. Ein öffentlicher Tipp löst keinen Neuaufbau aus.

- `PB_API_TOKEN` — Superuser-Token, Schreibzugriff auf `hervorhebungen`
- `HERVORHEBUNG_RATE_LIMIT_SALT` — Salt für die gehashte IP; in Produktion
  zwingend. 20 Tipps pro Stunde und IP, nur im Prozessspeicher
- optional `PB_URL` (Standard `http://127.0.0.1:8090`)

Die Collection heisst fest `hervorhebungen`, unabhängig von `PB_COLLECTION`.
Die Instanz ist der Ordnername von `CHREISPLUS_INSTANCE`. Gespeichert werden
Eintrag, Typ, Status, Zeitpunkt und Zähler. Keine IP, kein Cookie, kein
Fingerabdruck. `sichtbar_ab` und `gueltig_bis` setzt dieser Relay nicht.

### Mail-Abo (Block 4)

Public routes under `/de/abo/*` run in the same Node SSR process as Meldungen.
Production release layout and systemd examples:
[`docs/deploy/caddy-node.example.caddyfile`](../../docs/deploy/caddy-node.example.caddyfile).

They require the shared PocketBase/SMTP variables above plus:

- `CHREISPLUS_SITE` — required in production for signed links and digest URLs
- `ABO_HMAC_CURRENT_KID`, `ABO_HMAC_CURRENT_SECRET` — sign confirmation,
  management, unsubscribe, and bounce-envelope tokens (min. 32 bytes)
- optional `ABO_HMAC_PREVIOUS_KID`, `ABO_HMAC_PREVIOUS_SECRET` — accept links
  signed with the previous key during rotation; remove both after retirement
- `ABO_RATE_LIMIT_SALT` — hashed IP salt for `POST /de/abo/anmelden/` (required
  in production)
- `ABO_BOUNCE_LOCAL`, `ABO_BOUNCE_DOMAIN` — envelope return address for digest
  delivery (`local@domain`); operate a dedicated TLS mailbox with catch-all on
  that domain for DSN correlation
- `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS`, `IMAP_TLS` — poll the DSN
  mailbox; production requires `IMAP_TLS=true`
- optional `PB_URL`, optional `CHREISPLUS_BASE` (must match Caddy matchers and
  `import.meta.env.BASE_URL`)

**IMAP capabilities (separate concerns):**

- **UIDPLUS** — UID-based deletion of processed final DSNs from `INBOX`
- **MOVE** (or equivalent mailbox move) — unparseable DSN bodies to
  `Quarantine` without copying content into PocketBase

`CHREISPLUS_BASE` sets Astro `base` at build time (`import.meta.env.BASE_URL` in
SSR pages); the batch command reads the same value via `readBasePath`. Set
`Environment=CHREISPLUS_BASE=/` (or `/portal/`) in Node SSR and batch systemd to
match Caddy path matchers.

#### Daily batch command

Run only after staged build **and** symlink activation (`current/` →
`releases/<stamp>/`). See Caddyfile *Staged release procedure*. The staged tree carries
the full `core/` checkout (`src/`, integrations, schemas sources, `package.json`,
`node_modules/` after `npm ci`/`npm prune`). Working directory:
`current/core/web`.

```bash
cd core/web
CHREISPLUS_INSTANCE=/var/www/chreisplus/current/instance \
CHREISPLUS_SCHEMAS=/var/www/chreisplus/current/core/web/dist/schemas \
CHREISPLUS_SITE=https://example.org \
NODE_ENV=production \
npm run abo:batch
```

Do not pin a stale `CHREISPLUS_BUILD_TIME` in cron/systemd unless overriding
deliberately. The command reads CHREISPLUS_BUILD_TIME first, then
`{CHREISPLUS_INSTANCE}/state/build-meta.json` from the **activated** snapshot;
runtime must not fall back to wall clock.

The batch must log in to SMTP as the bounce mailbox: set `SMTP_USER`/`SMTP_PASS`
to the same login as `IMAP_USER`/`IMAP_PASS` for this command only. Digests use
`ABO_BOUNCE_LOCAL+<tag>@ABO_BOUNCE_DOMAIN` as envelope sender, and Infomaniak
accepts that only from the bounce mailbox's own login (any other login gets
`550 5.7.1 Sender mismatch`). Other site mail can keep its own `SMTP_USER`.
`SMTP_FROM` (e.g. `noreply@`) may stay as it is; the bounce login may send with it.

[`docs/deploy/abo-batch.sh`](../../docs/deploy/abo-batch.sh) runs the batch in the
Node container with that login. [`docs/deploy/daily-harvest.sh`](../../docs/deploy/daily-harvest.sh)
is the daily cron entry: harvest and build via `stage-release.sh`, then the batch.
Both mail `PIPELINE_ALERT_EMAIL` (the harvest alert address, default
`info@chreis.plus`) through [`docs/deploy/pipeline-alert.sh`](../../docs/deploy/pipeline-alert.sh)
when a step fails: a failed harvest or build, a run blocked by a still-held
lock, or a failed batch (with its JSON summary). Without that, a failed step
stops the day silently: no site update and no digests.
`bash pipeline-alert.sh --test` sends a test alert.

Set every required Abo env var from `readAboEnv` (`PB_API_TOKEN`, all `SMTP_*`,
all `ABO_*` signing/bounce/rate-limit names, all `IMAP_*`).

Run order: **scheduled harvest (`chreisplus run`, no `--force`) → atomic web build/deploy snapshot → `npm run abo:batch`**.
Harvest and the Abo batch share one daily systemd timer or cron. Without
`--force`, a run crawls only due sources (`taeglich` after 20 hours,
`woechentlich` after 6 days, `monatlich` after 25 days; `manuell` never).
`stage-release.sh` passes `--force` and is the deploy, not this schedule.
Weekly and monthly subscriptions still execute in this daily pass.

The batch deletes pending rows older than seven days, polls IMAP for final DSNs,
evaluates due confirmed Abos with a transactional lease, sends non-empty digests
over SMTP (STARTTLS on port 587 via `smtpTransportOptions`), and advances state
only after SMTP acceptance. SMTP failure leaves comparison boundaries unchanged
for retry on the next run. There is no exactly-once guarantee: if the process
crashes after SMTP acceptance but before PocketBase updates, the next run may
resend the same digest because boundaries were not advanced. `atLeastOnceRisk`
in the JSON summary counts SMTP success followed by `PersistenceError` in the
**same batch run** only — not cross-run duplicates from process crashes.

Process exit: `0` on success, `1` on misconfiguration (`env_invalid`,
`build_instant_unavailable`, `dataset_load_failed`, …) or a failed batch summary.
Stdout is one JSON line; secrets never appear in logs or CLI output.

`CHREISPLUS_NOW` (ISO instant) freezes the **display** clock for agenda,
`zeit` filters, and request-time past-cut on Aktivität/mixed list/map. Freeze it
when starting `preview:node` for a11y (same instant as `CHREISPLUS_BUILD_TIME`,
e.g. `2026-09-01T10:30:00+02:00` for beispiel-stadt). Production leaves it unset
so Node uses the request time. `CHREISPLUS_BUILD_TIME` / `state/build-meta.json`
still freeze the visible agenda **Stand** and Abo batch identity — not the
«heute» window.

Agenda URLs, list/map URLs with `zeit/`, and Aktivität or mixed (`typ` unset)
list/map URLs are SSR-only (no files under `dist/client/`). `filter-prerender`
still snapshots Treffpunkt and Ressource list/map hits **without** `zeit`. Daily
builds remain required for data freshness, not for the calendar day of the
agenda.

At build time, `state/build-meta.json` is written next to the instance with the same frozen
`buildInstant`. The Node SSR process reads `CHREISPLUS_BUILD_TIME` first, then that file; in
production it **must not** fall back to wall clock (set the env var or ship the meta file).
During `npm run build`, the build clock comes from `CHREISPLUS_BUILD_TIME` or the current time —
**not** from any pre-existing `build-meta.json`. JSON entity schemas are copied to `dist/schemas/`
for production SSR (`CHREISPLUS_SCHEMAS` overrides the path if needed).

`npm run dev` serves pages. `sitemap.xml`, `robots.txt`, and `export/` appear after `npm run build`. Use `npm run preview` after a build to click the Diagnose export links.

### Build output and Node preview

| Path | Inhalt |
|---|---|
| `dist/client/` | Statisches HTML, Assets, Exporte — Caddy `root` |
| `dist/server/entry.mjs` | Node-Standalone-Handler für on-demand Filter |
| `dist/schemas/` | JSON-Schemas für SSR-Validierung (oder `CHREISPLUS_SCHEMAS`) |
| `dist/filter-prerender-paths.json` | Manifest der hit-only Filter (intern) |

`npm run preview:node` startet den SSR-Handler auf Port 4321 (localhost). Für lokale Abnahme
ohne Caddy: statische Dateien aus `dist/client/` und Filter-SSR über den Node-Prozess.

**Astro 7 + hit-only:** Catch-all-Routen haben `prerender = false`; Treffpunkt/Ressource-Treffer **ohne** `zeit/` werden nach `astro build` per SSR-Snapshot nach `dist/client/` kopiert (`filter-prerender`-Integration). Aktivität- und gemischte Liste/Karte sind immer Node-SSR. Leere gültige Treffpunkt/Ressource-Filter existieren nur on demand — `astro preview` allein zeigt dafür 404, bis Node läuft.

**Gemessen 2026-09-09 (Astro-only Diagnose-Build):** Ohne `filterPrerender()` fehlen
repräsentative Treffer-HTML-Dateien unter `dist/client/` für Liste
(`de/liste/treffpunkt/`) und Karte (`de/karte/treffpunkt/`). Die Integration bleibt daher erforderlich und wird beibehalten.

Invalid filter grammar on the three mounts returns HTTP 404 from Node (`Response(null, 404)` in the catch-alls). The `@astrojs/node` adapter renders `404.astro`, not the static `dist/404.html` Caddy uses elsewhere.

The map runtime and basemap are self-hosted. Source assets live in `public/karte/`; builds copy them to `dist/karte/`. No third-party map script, style, font, or tile endpoint is required at runtime.

`public/karte/basemap.fixture.pmtiles` is only a tiny offline CI smoke fixture
(`Protomaps/basemaps` `test_fixture`). Production uses `public/karte/basemap.pmtiles`
(a self-hosted Protomaps extract). The checked-in `basemap-style.json` is the
Protomaps **white** data-viz flavour, with German labels in Roboto Regular
and Black. Glyph PBFs live under `public/karte/fonts/` and are generated from
the same instance Roboto `woff2` files as the website (`npm run karte:fonts`).
Regenerate the style with `npm run karte:style` after changing flavour or language.

If the archive filename changes, update `public/karte/basemap-style.json`; the
client reads the filename from the style source URL. Attribution is
`OpenStreetMap-Mitwirkende (ODbL) | Protomaps`.

When a map has no pins, its initial bounds come from the instance's
`geo/quartiere.geojson`. If that file contains no usable coordinates, the
client uses a neutral world view (`[0, 0]`, zoom 1), never a city-specific
default.

Follow-ups outside Block 2.6 are client-side filter updates without navigation, map embeds on list/detail pages, and completing GZ-dependent geodata.

## Deployment

Die Seite wird auf dem **eigenen Server (Infomaniak Public Cloud, Caddy als Reverse Proxy)** ausgeliefert — nicht auf GitHub Pages. `base` ist `/` (kein Projektpräfix), `site` kommt aus `CHREISPLUS_SITE`, `trailingSlash` ist `always`. Sicherheits-Header (CSP u. a.) setzt Caddy, nicht das HTML. Internes Probe-Deployment, Adapter-Lauf und Zeitmessung: README des Repositoriums → *Internal probe*.
