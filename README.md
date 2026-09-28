# chreisplus

Verzeichnis soziokultureller Treffpunkte, Aktivitäten und Ressourcen in Zürich.

Einstieg: [`docs/ARCHITEKTUR.md`](docs/ARCHITEKTUR.md)

Massgebliche Produktdokumentation: [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) · [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)

## Deployment

**Die Plattform läuft auf dem eigenen Server in der Infomaniak Public Cloud, mit Caddy als Reverse Proxy.**

Kein GitHub Pages, kein Netlify, kein Cloudflare Pages, kein Vercel.

Es gibt keinen GitHub-Pages-Workflow und keine andere Managed-Hosting-Pipeline in diesem Repo. CI testet nur und legt kein Artefakt ab. Auslieferung läuft über den eigenen Server (Caddy): Operator-Skript [`docs/deploy/stage-release.sh`](docs/deploy/stage-release.sh), atomarer Symlink-Wechsel.

Ein Quellen-`aktiv`-Toggle startet
[`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh): Das Skript
übernimmt den aktiven Instanz-Snapshot, führt `chreisplus quellen-aktiv` und
danach `astro build` aus und schaltet den neuen Release per atomarem Symlink
live — ohne Pipeline-`--force`. Für Pipeline und Rebuild sind `PB_API_TOKEN`
und `PB_HOST_URL` (Standard `http://127.0.0.1:8090`) zu setzen; nicht die
Docker-DNS-`PB_URL` des Node-Containers. Der PocketBase-Prozess benötigt
`QUELLEN_REBUILD_URL`.

Ein Wechsel der Saison in PocketBase (`saison`) startet dasselbe
[`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh). Das Skript
führt nach `chreisplus quellen-aktiv` auch `chreisplus saison` aus und
übernimmt die Farben der gewählten Saison aus `theme.yml`. Fehlt
`QUELLEN_REBUILD_URL`, bleibt die Saison gespeichert und `rebuild_status`
wird `fehlgeschlagen`.

### Internes Probe-Deployment

Ziel dieses ersten Laufs: Adapter gegen die echten Zürich-Quellen sehen, Pipeline- und Seitenzeiten messen, die Site hinter Caddy ausliefern. HTTP Auth kommt später (`basic_auth` in der Caddyfile ist vorbereitet, aber auskommentiert). Mail-Abo, SMTP, IMAP und der tägliche Batch sind für die Probe **nicht** nötig; Node-SSR braucht nur Instanz, Schemas, Site und `HOST`/`PORT`. PocketBase kann später unter `/pb/` dazukommen.

**Voraussetzungen auf dem Server:** Python ≥ 3.12 (CI: 3.14), [uv](https://docs.astral.sh/uv/), Node.js 24 (Active LTS; CI und `core/web` `engines`), npm, Caddy, `rsync`, systemd. DNS A/AAAA auf den Server; Ports 80 und 443 erreichbar, damit Caddy per ACME ein Zertifikat holt. In der Caddyfile steht ein Hostname (`example.org` ersetzen), nicht nur `:443`.

**Einmalig anlegen:**

```bash
sudo mkdir -p /srv /var/www/chreisplus/releases
sudo git clone <dieses-repo> /srv/chreisplus-source
# optionaler Seed, sonst nimmt stage-release.sh instance-zuerich aus dem Checkout
sudo rsync -a /srv/chreisplus-source/instance-zuerich/ /var/www/chreisplus/instance-seed/
```

Caddyfile aus [`docs/deploy/caddy-node.example.caddyfile`](docs/deploy/caddy-node.example.caddyfile) kopieren, Hostname und später `basic_auth` setzen. Node-Unit wie im selben File, für die Probe mindestens:

```text
WorkingDirectory=/var/www/chreisplus/current/core/web
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=4321
Environment=CHREISPLUS_INSTANCE=/var/www/chreisplus/current/instance
Environment=CHREISPLUS_SCHEMAS=/var/www/chreisplus/current/core/web/dist/schemas
Environment=CHREISPLUS_SITE=https://example.org
Environment=CHREISPLUS_BASE=/
ExecStart=/usr/bin/node /var/www/chreisplus/current/core/web/dist/server/entry.mjs
```

Dann `CHREISPLUS_SITE` in `stage-release.sh` auf dieselbe HTTPS-Origin setzen und mit `PB_API_TOKEN` (und optional `PB_HOST_URL`) ausführen (`bash docs/deploy/stage-release.sh`). Das Skript startet die Pipeline mit `--force` gegen die gestagte Instanz (Adapter in Aktion), baut die Site und aktiviert `current/`. Ohne Token bricht es ab, damit die Harvest nicht auf YAML-`aktiv` fail-open geht.

**Adapter sehen:** nach dem Lauf `{instance}/state/run-report.json` — pro Quelle `status`, `new`, `changed`, `removed`, `errors`. Die Diagnose-Seite `/diagnostics/` zeigt denselben Stand. Ein zweiter Lauf ohne `--force` überspringt nicht fällige Quellen.

**Performance messen:** `"duration"` in `run-report.json` ist die Pipeline-Gesamtzeit in Sekunden. Zusätzlich `time` um `npm run build` im Skript bzw. nach dem Deploy:

```bash
curl -o /dev/null -s -w 'dns=%{time_namelookup} ttfb=%{time_starttransfer} total=%{time_total}\n' \
  https://example.org/de/
curl -o /dev/null -s -w 'total=%{time_total} size=%{size_download}\n' \
  https://example.org/de/karte/
```

HTTP Auth: `caddy hash-password`, dann den auskommentierten `basic_auth`-Block in der Caddyfile aktivieren und Caddy reloaden. Bis dahin ist die Probe nur über Netzrestriktion intern.

| Punkt | Vorgabe |
|---|---|
| `base` | `/` — eigene Domain im Wurzelverzeichnis, nie ein Repo-/Projektpräfix |
| `site` | echte Domain über `CHREISPLUS_SITE` |
| `trailingSlash` | `always`; Caddy löst Verzeichnis-URLs auf `index.html` auf und leitet die Variante ohne Schrägstrich dorthin um |
| 404 | Caddy `handle_errors` auf die gebaute 404-Seite |
| HTTPS | Caddy ACME, sobald die Caddyfile einen Hostnamen hat |
| HSTS | expliziter `Strict-Transport-Security`-Header in der Caddyfile, nicht automatisch |
| Sicherheits-Header | CSP und übrige Header in der **Caddyfile**, nicht als `<meta>` im HTML |
| PocketBase | `/pb/` hinter derselben Caddy-Instanz, **gleiche Herkunft** wie die Website — kein CORS, kein fremder Host |
| Meldungs-Relay | `POST /de/meldung/senden/` geht immer an den bestehenden Node-SSR-Prozess |
| Mail-Abo-Relay | `POST /de/abo/*` und alle Abo-Verwaltungsseiten gehen immer an denselben Node-SSR-Prozess |
| Veröffentlichung | `docs/deploy/stage-release.sh` schaltet **atomar** um (Symlink-Wechsel); CI testet nur |

### PocketBase und Meldungs-Relay

PocketBase läuft lokal auf `127.0.0.1:8090`; Installation, Migrationen,
Superuser und Token sind in
[`core/pocketbase/README.md`](core/pocketbase/README.md) beschrieben. Öffentlich
ist die Admin-Oberfläche unter `/pb/_/` und die API unter `/pb/api/` erreichbar.

Die Caddy-Konfiguration verwendet bewusst `handle_path /pb/*`: Caddy entfernt
also `/pb`, bevor die Anfrage PocketBase erreicht. Das passt zu den in
`core/pocketbase/README.md` dokumentierten direkten PocketBase-Pfaden `/_/` und
`/api/...` und zur PocketBase-Empfehlung für Subpath-Reverse-Proxies mit
Rewrite. Eine ungestrippte Variante wird nicht parallel unterstützt.
Lokal verifiziert mit einem Node-Strip-Proxy und PocketBase v0.40.2
(`/pb/_/`, Admin-Assets und `/pb/api/health`: HTTP 200).

PocketBase kennt den Subpfad nicht und setzt bei Redirects oft
wurzelabsolute `Location`-Header (`/_/`, `/api/...`). Die Beispiel-Caddyfile
schreibt diese mit `header_down Location ^/ /pb/` zurück unter `/pb/` und
leitet `/pb` bzw. `/pb/_` per `redir` auf die Slash-Varianten um — sonst
landen Login/Logout und Trailing-Slash-Flows auf der öffentlichen Site.

Formulare senden an `/de/meldung/senden/`. Dieser Pfad wird unabhängig von
statischen Dateien an den Astro-Node-Prozess weitergereicht. Der Relay schreibt
serverseitig nach PocketBase und verschickt über Infomaniak SMTP eine Nachricht
an `MODERATION_EMAIL`. Die Moderations-Mail enthält bewusst keine
Kontaktadresse, sondern nur `Kontakt: vorhanden` bzw. `keine`; die Adresse steht
im PocketBase-Admin.

`POST /de/hervorheben/senden/` nimmt einen Tipp auf eine Detailseite an und
schreibt eine Zeile in die Collection `hervorhebungen`. Ein öffentlicher Tipp löst keinen Neuaufbau aus.
Eine Statusänderung auf `fixiert` oder `gesperrt`, oder zurück, startet den Neuaufbau mit [`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh). Ein neuer Eintrag, der schon `fixiert` oder `gesperrt` ist, ebenfalls. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar. `chreisplus quellen-aktiv` schreibt dabei auch `state/hervorhebungen.json`. Ohne `QUELLEN_REBUILD_URL` bleibt der Status gespeichert, und es startet kein Neuaufbau.

Die Rate-Limit-Kennung stammt aus `X-Forwarded-For`. Caddy **überschreibt**
diesen Header für den Relay (`header_up X-Forwarded-For {remote_host}`), damit
Clients ihn nicht fälschen können; der Relay wertet den letzten Eintrag aus,
also genau den von Caddy gesetzten. Ohne diese Zeile in der Caddyfile ist das
Rate-Limit umgehbar.

Caddy terminiert TLS; der Node-Prozess sieht intern HTTP. Astro prüft bei
Formular-POSTs den Browser-`Origin` gegen die Request-URL und antwortet sonst
mit `403 Cross-site POST form submissions are forbidden`. Deshalb setzt Caddy
zusätzlich `X-Forwarded-Proto` und `X-Forwarded-Host`, und `astro.config.ts`
trägt `CHREISPLUS_SITE` als `security.allowedDomains` ein — ohne diese Whitelist
ignoriert Astro die Forwarded-Header. Das ist kein CSP-Problem;
`form-action 'self'` bleibt korrekt, weil die Formulare same-origin posten.

Der Relay prüft seine Konfiguration beim ersten Request und bricht mit einem
Fehler ab, wenn eine Pflichtvariable fehlt oder `SMTP_PORT` keine gültige
Portnummer ist — lieber lautes Scheitern als stille Fehl-Zustellungen.

Für den Node-Prozess sind folgende Variablen zu setzen:

- Plattform: `CHREISPLUS_SITE`, `CHREISPLUS_INSTANCE`,
  `CHREISPLUS_SCHEMAS` sowie `CHREISPLUS_BUILD_TIME` oder
  `{instance}/state/build-meta.json`
- PocketBase: `PB_API_TOKEN`; optional `PB_URL`
  (Standard `http://127.0.0.1:8090`) und `PB_COLLECTION`
  (Standard `meldungen`)
- SMTP: `SMTP_HOST=mail.infomaniak.com`, `SMTP_PORT=587`, `SMTP_USER`,
  `SMTP_PASS`, `SMTP_FROM`, `MODERATION_EMAIL`
- Missbrauchsschutz: `MELDUNG_RATE_LIMIT_SALT` (geheimer Zufallswert)

Alle Zugangsdaten bleiben serverseitig und dürfen weder committed noch als
`PUBLIC_*` ausgeliefert werden. Die CSP braucht keine zusätzlichen
Drittanbieter: `/pb/` und der Relay sind same-origin; `form-action 'self'`
erlaubt das Formularziel.

### Pipeline-Lauf (Python, nicht Node)

Der Harvest (`uv run --project core chreisplus run …`) kann Läufe optional in
PocketBase (`quellen_laeufe`) protokollieren und bei Fehlerübergängen per Mail
alarmieren — unabhängig vom Node-Relay und vom Abo-Batch.

Harvest und Abo-Batch teilen sich einen Zeitplan (mindestens täglich, ein
systemd-Timer oder Cron). Der geplante Harvest läuft **ohne** `--force` und
crawlt nur fällige Quellen; siehe *Täglicher Zeitplan*.

- PocketBase: `PB_API_TOKEN`; optional `PB_URL` (Standard `http://127.0.0.1:8090`).
  Host-Skripte (`stage-release.sh`, `rebuild-site.sh`) setzen `PB_URL` aus
  `PB_HOST_URL` (Standard Loopback) und verlangen den Token.
  Fehlt der Token oder ist er leer, entfällt das Run-Log **still** (typisch in CI)
  und `quellen`-Sync schreibt die Snapshot-Datei aus YAML `aktiv`.
- SMTP: dieselben `SMTP_*`-Variablen wie für Node, wenn Mails versendet werden sollen.
- `PIPELINE_ALERT_EMAIL` (Standard `info@chreisplus.ch`) — Empfänger der Pipeline-Alerts.
- `CHREISPLUS_SITE` — öffentliche Origin für Diagnose- und Quellenverzeichnis-Links in der Mail.

Ist der Token gesetzt, PocketBase aber nicht erreichbar, **bricht der Harvest beim
`quellen`-Sync ab** (keine Crawls, Snapshot unverändert, Exit 1). Ein Fehler nur
im Run-Log (`quellen_laeufe`) erscheint als Warnung `health_log_failed` und
ändert den Exit-Code nicht.

### Mail-Abo-Relay und täglicher Batch

Alle Pfade unter `/de/abo/*` werden wie das Meldungs-Relay **vor** der
statischen Auslieferung an den Astro-Node-Prozess proxied. Caddy setzt
`header_up X-Forwarded-For {remote_host}` — dieselbe vertrauenswürdige
Client-IP-Grenze wie bei `POST /de/meldung/senden/` — und
`X-Forwarded-Proto`/`X-Forwarded-Host`, damit Astros Origin-Check die
öffentliche HTTPS-Origin erkennt. Der Relay prüft
Honeypot und Rate-Limit serverseitig; Antworten verraten nie, ob eine
Adresse schon existiert.

**Release-Baum** — aktiv nur nach Symlink-Umschaltung (`current` → `releases/<stamp>/`):

```text
/srv/chreisplus-source/core/              # Checkout-Root (rsync-Quelle)
/var/www/chreisplus/releases/<stamp>/     # gestaged, noch nicht live
  instance/                               # aus current/ geseedet oder instance-seed/
    data/  kategorien.yml  quellen/  geo/  state/build-meta.json
  core/                                   # vollständiges core/ (Python + web/)
    pyproject.toml  web/src/  web/dist/

/var/www/chreisplus/current/              # Symlink auf releases/<stamp>/
  instance/          core/web/dist/client/   # Caddy root
  core/web/dist/server/entry.mjs            # Node SSR + Batch (tsx in dependencies)
```

**Gestaffeltes Deploy** (ausführbares Shell-Skript mit `set -euo pipefail`:
[`docs/deploy/stage-release.sh`](docs/deploy/stage-release.sh), identisch im
Abschnitt *Staged release procedure* der Beispiel-Caddyfile — jeder Fehler stoppt vor `ln -sfn`):

1. `SOURCE=/srv/chreisplus-source`, `STAGED=releases/$STAMP/` — **nicht** durch `current/` schreiben.
2. `$STAGED/instance/` aus `$CURRENT/instance/` seeden (`if [ -L "$CURRENT" ]`); sonst
   **vollständiger Instanz-Snapshot** in `instance-seed/` wenn historische Daten existieren:
   `data/` mit Entity-JSON (`first_seen` erhalten), `kategorien.yml`, `quellen/`, `geo/`, `state/`.
   Bei einer wirklich neuen Site: vollständiger Quell-/Config-Seed zum Bauen.
   Fehlt `instance-seed/`, seeden die Probe aus `$SOURCE/instance-zuerich/`.
   Die aktive Instanz unter `current/` wird **nie** in-place mutiert.
3. `rm -f "$STAGED/instance/state/build-meta.json"` — veraltete Metadaten vor dem Build entfernen.
4. `rsync -a "$SOURCE/core/" "$STAGED/core/"` — vollständige Build-/Runtime-Closure.
5. Pipeline: `uv run --project "$STAGED/core" … --instance "$STAGED/instance"`.
6. `cd "$STAGED/core/web"`: `npm ci` → `BUILD_STARTED_AT=…` → `npm run build` →
   `node src/scripts/validate-build-meta.mjs` (nichtleeres JSON, endliches ISO-`buildInstant`,
   nicht älter als Build-Start, Pfad `$STAGED/instance/state/build-meta.json`) →
   `npm prune --omit=dev` → `test -x node_modules/.bin/tsx`
   (`tsx` ist production dependency; kein `npm install` nach prune).
7. `ln -sfn "$STAGED" "$CURRENT"` — einziger Aktivierungsschritt; danach SSR reload und Batch.

Caddy `root` zeigt auf `/var/www/chreisplus/current/core/web/dist/client`.
Node-SSR und Batch lesen `buildInstant` aus der **aktivierten**
`instance/state/build-meta.json` (`CHREISPLUS_BUILD_TIME` nur als Override).

Der Node-Prozess und der Batch-Befehl teilen sich SMTP-, PocketBase- und
Abo-Konfiguration. Keine Variable verwendet `PUBLIC_*`.

**Pflichtvariablen (Relay und Batch, exakte Namen aus `readAboEnv`):**

- Plattform: `CHREISPLUS_SITE` (Produktion: HTTPS-Origin), `CHREISPLUS_INSTANCE`,
  `CHREISPLUS_SCHEMAS`
- PocketBase: `PB_API_TOKEN`; optional `PB_URL` (Standard `http://127.0.0.1:8090`)
- SMTP: `SMTP_HOST=mail.infomaniak.com`, `SMTP_PORT=587`, `SMTP_USER`,
  `SMTP_PASS`, `SMTP_FROM`
- HMAC: `ABO_HMAC_CURRENT_KID`, `ABO_HMAC_CURRENT_SECRET` (mindestens 32 Byte)
- Missbrauchsschutz: `ABO_RATE_LIMIT_SALT` (Produktion zwingend)
- Bounce-Umschlag: `ABO_BOUNCE_LOCAL`, `ABO_BOUNCE_DOMAIN` — Return-Path für
  Digests; eigenes TLS-Postfach mit Catch-all auf dieser Domain
- DSN-IMAP: `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS`, `IMAP_TLS=true`
  (Produktion). Infomaniak liefert finale Zustellfehler als E-Mails

**IMAP-Fähigkeiten (getrennt):**

- **UIDPLUS** — UID-basiertes Löschen verarbeiteter finaler DSNs aus `INBOX`
- **MOVE** (oder äquivalente Mailbox-Verschiebung) — unparsebare DSNs nach
  `Quarantine` (Inhalt wird nicht nach PocketBase kopiert)

**Optionale Rotation:**

- `ABO_HMAC_PREVIOUS_KID`, `ABO_HMAC_PREVIOUS_SECRET` — akzeptiert noch
  gültige Links der vorherigen Schlüsselgeneration; neue Tokens nur mit dem
  aktuellen Paar. Nach Rotation vorheriges Paar entfernen.

**`CHREISPLUS_BASE` und Caddy:** Astro liest `CHREISPLUS_BASE` beim Build;
SSR nutzt `import.meta.env.BASE_URL`. Der Batch liest dieselbe Basis über
`readBasePath(CHREISPLUS_BASE)`. Setzen Sie `Environment=CHREISPLUS_BASE=/`
(oder `/portal/`) in **Node-SSR- und Batch-systemd** und passen Sie Caddy-Matcher
an (`/de/abo/*` bzw. `/portal/de/abo/*`) — siehe
[`docs/deploy/caddy-node.example.caddyfile`](docs/deploy/caddy-node.example.caddyfile).

**Täglicher Zeitplan** — Harvest und Abo-Batch, ein systemd-Timer oder Cron,
mindestens einmal täglich. Wöchentliche und monatliche Quellen bzw. Abos
werden in diesem Lauf nur bedient, wenn sie fällig sind:

```text
Harvest (chreisplus run, ohne --force) → gestaged build → Symlink-Aktivierung → npm run abo:batch
```

Ohne `--force` crawlt der Harvest nur fällige Quellen: `taeglich` ab 20 Stunden
seit dem letzten Erfolg, `woechentlich` ab 6 Tagen, `monatlich` ab 25 Tagen;
`manuell` nie. Eine fehlgeschlagene Quelle bleibt fällig und wird beim nächsten
Lauf erneut versucht. [`stage-release.sh`](docs/deploy/stage-release.sh) setzt
`--force` und ist der Deploy, nicht dieser Zeitplan.

1. Staging wie die Release-Prozedur (Seed, veraltete `build-meta` entfernen, `core/` rsyncen), dann `chreisplus run` **ohne** `--force`, danach Build und `validate-build-meta`.
2. `node src/scripts/validate-build-meta.mjs` auf `releases/$STAMP/instance/state/build-meta.json` vor `ln -sfn`.
3. `ln -sfn` aktiviert `current/`; Node-SSR reload.
4. `npm run abo:batch` unter `current/core/web` (siehe Beispiel-Caddyfile).

Der Batch löscht unbestätigte Zeilen älter als **sieben Tage**, verarbeitet
finale RFC-3464-Hard-Bounces, bewertet `first_seen` gegen `letzte_pruefung_am`
und `buildInstant`, versendet nur nicht-leere Digests. **SMTP-Fehler** lassen
Prüfgrenze und `naechster_lauf_am` unverändert — der nächste Tageslauf
wiederholt. **SMTP-Annahme** setzt Grenze, `letzter_versand_am` und nächsten
Termin. Pro Abo gilt ein transaktionaler **Versand-Lease**.

**Kein Exactly-once:** Zustand wird erst nach SMTP-Annahme fortgeschrieben.
Stürzt der Prozess danach vor dem PocketBase-Update ab, bleiben Grenzen
unverändert — der nächste Lauf kann **dieselbe Digest-Mail erneut senden**.
`atLeastOnceRisk` zählt SMTP-Erfolg mit anschliessendem `PersistenceError`
**im selben Batch-Lauf**; es erfasst keine Prozessabstürze zwischen Läufen.

Exit-Codes: `0` bei Erfolg, `1` bei globaler Fehlkonfiguration oder
Batch-Fehler — siehe `core/web/README.md`.

Details zu PocketBase-Feldern, Datetime-Filtern und lokalem API-Smoke:
[`core/pocketbase/README.md`](core/pocketbase/README.md). Web-Build,
Preview und Accessibility-Inventar:
[`core/web/README.md`](core/web/README.md).

### Node-SSR für Filter-URLs

Treffpunkt- und Ressource-Liste/Karte **ohne** `zeit/` bleiben **hit-only** als statische HTML-Dateien; gültige Kombinationen ohne Treffer werden **on demand** per kleinem Node-Prozess (`@astrojs/node`, `npm run preview:node` im `core/web`-Artefakt) aus dem gleichen Instanz-Snapshot gerendert.

Aktivität- und gemischte (`typ` ungesetzt) Liste/Karte sind **immer** Node-SSR — wie die Startseite (`/` und `/de/`), Agenda (`/de/agenda/*`), Kreis-Landings (`/de/kreis/*`) und Liste/Karte mit `zeit/` — und liegen nicht in `dist/client/`. Production lässt `CHREISPLUS_NOW` ungesetzt (Anzeigeuhr ist `new Date()`). Ist Node down, antwortet Caddy mit 503 auf diese SSR-URLs.

| Komponente | Pfad / Befehl |
|---|---|
| Statisches `dist/client/` | Hubs, Details, Exporte, Treffpunkt/Ressource-Liste/Karte mit ≥ 1 Treffer und ohne `zeit/` |
| Node-Einstieg | `core/web/dist/server/entry.mjs` (Port z. B. `4321`, localhost) |
| Instanz-Daten | `CHREISPLUS_INSTANCE` → Verzeichnis mit `data/`, `kategorien.yml`, `geo/` |
| JSON-Schemas | `core/web/dist/schemas/` (aus Build) oder `CHREISPLUS_SCHEMAS` — **Pflicht für SSR** |
| Eingefrorene Uhr | `CHREISPLUS_BUILD_TIME` **oder** `{instance}/state/build-meta.json` — **Pflicht in Production-SSR**; aktivierte Snapshot-Meta, nicht veraltete systemd-Werte |

**Caddy:** statische Dateien zuerst; für die vier Mount-Prefixe Datei-Treffer → `file_server`, sonst `reverse_proxy` zum Node-Prozess; `handle_errors` liefert `503.html` bei Proxy-Ausfall. Beispiel: [`docs/deploy/caddy-node.example.caddyfile`](docs/deploy/caddy-node.example.caddyfile).

**Atomarer Deploy:** Symlink-Wechsel aktualisiert `dist/` **und** den Node-Prozess (Reload/Restart mit neuem `CHREISPLUS_INSTANCE` und gleichem `buildInstant`), damit Prerender und SSR während des Rollouts nicht auseinanderlaufen. Operatoren müssen `CHREISPLUS_BUILD_TIME` setzen oder `state/build-meta.json` mit dem Instanz-Bundle ausliefern.

**Invalid filter grammar:** Catch-alls return `Response(null, { status: 404 })` for parser failures. The Node adapter renders the app `404.astro` page — not the static `dist/404.html` that Caddy serves for other paths (`Astro.rewrite` to the static 404 is a possible follow-up).

**Phase A ohne Node:** Solange kein Node-Prozess läuft, liefern Caddy/statische Previews Aktivität- und gemischte Liste/Karte sowie Agenda/`zeit/` als 503. Leere gültige Treffpunkt/Ressource-Filter ohne `zeit/` sind 404, bis Node läuft — danach «Keine Einträge.» und `noindex`.

## License

The **code** in this repository is licensed under the [Apache License 2.0](./LICENSE).

The **data** produced and published by this project (e.g. `.geojson`, `.ics`, and JSON-LD exports) is licensed separately under [CC BY-SA 4.0](./DATA-LICENSE.md).
