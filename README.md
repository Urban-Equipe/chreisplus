# chreisplus

Verzeichnis soziokultureller Treffpunkte, Aktivitäten und Ressourcen in Zürich.

Massgebliche Produktdokumentation: [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) · [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)

## Deployment

**Die Plattform läuft auf dem eigenen Server in der Infomaniak Public Cloud, mit Caddy als Reverse Proxy.**

Kein GitHub Pages, kein Netlify, kein Cloudflare Pages, kein Vercel.

| Punkt | Vorgabe |
|---|---|
| `base` | `/` — eigene Domain im Wurzelverzeichnis, nie ein Repo-/Projektpräfix |
| `site` | echte Domain über `CHREISPLUS_SITE` |
| `trailingSlash` | `always`; Caddy löst Verzeichnis-URLs auf `index.html` auf und leitet die Variante ohne Schrägstrich dorthin um |
| 404 | Caddy `handle_errors` auf die gebaute 404-Seite |
| HTTPS / HSTS | Caddy, automatisch via ACME |
| Sicherheits-Header | CSP und übrige Header in der **Caddyfile**, nicht als `<meta>` im HTML |
| PocketBase | `/pb/` hinter derselben Caddy-Instanz, **gleiche Herkunft** wie die Website — kein CORS, kein fremder Host |
| Meldungs-Relay | `POST /de/meldung/senden/` geht immer an den bestehenden Node-SSR-Prozess |
| Veröffentlichung | CI legt das Build-Artefakt ab und schaltet **atomar** um (Symlink-Wechsel) |

Es gibt keinen GitHub-Pages-Workflow und keine andere Managed-Hosting-Pipeline in diesem Repo. Auslieferung läuft über den eigenen Server (Caddy).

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

Die Rate-Limit-Kennung stammt aus `X-Forwarded-For`. Caddy **überschreibt**
diesen Header für den Relay (`header_up X-Forwarded-For {remote_host}`), damit
Clients ihn nicht fälschen können; der Relay wertet den letzten Eintrag aus,
also genau den von Caddy gesetzten. Ohne diese Zeile in der Caddyfile ist das
Rate-Limit umgehbar.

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

### Node-SSR für Filter-URLs

Filter unter `/de/liste/*`, `/de/karte/*` und `/de/agenda/*` werden **hit-only** als statische HTML-Dateien gebaut; gültige Kombinationen ohne Treffer werden **on demand** per kleinem Node-Prozess (`@astrojs/node`, `npm run preview:node` im `core/web`-Artefakt) aus dem gleichen Instanz-Snapshot gerendert.

| Komponente | Pfad / Befehl |
|---|---|
| Statisches `dist/` | Hubs, Details, Exporte, alle Filter mit ≥ 1 Treffer |
| Node-Einstieg | `core/web/dist/server/entry.mjs` (Port z. B. `4321`, localhost) |
| Instanz-Daten | `CHREISPLUS_INSTANCE` → Verzeichnis mit `data/`, `kategorien.yml`, `geo/` |
| JSON-Schemas | `dist/schemas/` (aus Build) oder `CHREISPLUS_SCHEMAS` — **Pflicht für SSR** |
| Eingefrorene Uhr | `CHREISPLUS_BUILD_TIME` **oder** `{instance}/state/build-meta.json` — **Pflicht in Production-SSR**; Build nutzt Env oder aktuelle Uhr, liest Meta nicht |

**Caddy:** statische Dateien zuerst; für die drei Mount-Prefixe Datei-Treffer → `file_server`, sonst `reverse_proxy` zum Node-Prozess; `handle_errors` liefert `503.html` bei Proxy-Ausfall. Beispiel: [`docs/deploy/caddy-node.example.caddyfile`](docs/deploy/caddy-node.example.caddyfile).

**Atomarer Deploy:** Symlink-Wechsel aktualisiert `dist/` **und** den Node-Prozess (Reload/Restart mit neuem `CHREISPLUS_INSTANCE` und gleichem `buildInstant`), damit Prerender und SSR während des Rollouts nicht auseinanderlaufen. Operatoren müssen `CHREISPLUS_BUILD_TIME` setzen oder `state/build-meta.json` mit dem Instanz-Bundle ausliefern.

**Invalid filter grammar:** Catch-alls return `Response(null, { status: 404 })` for parser failures. The Node adapter renders the app `404.astro` page — not the static `dist/404.html` that Caddy serves for other paths (`Astro.rewrite` to the static 404 is a possible follow-up).

**Phase A ohne Node:** Solange kein Node-Prozess läuft, liefern statische Previews leere gültige Filter-URLs als 404; nach Node-Go-Live antworten sie mit «Keine Einträge.» und `noindex`.

## License

The **code** in this repository is licensed under the [Apache License 2.0](./LICENSE).

The **data** produced and published by this project (e.g. `.geojson`, `.ics`, and JSON-LD exports) is licensed separately under [CC BY-SA 4.0](./DATA-LICENSE.md).
