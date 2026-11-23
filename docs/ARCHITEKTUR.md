# Architektur — Kurzfassung

*Orientierung auf einer Seite. Wer hier fertig ist, weiss genug, um eine Aufgabe
einzuordnen — und muss nicht fünf Dokumente lesen, um anzufangen.*

**Das hier ist keine Code-Karte.** Für Aufrufgraph, Modulabhängigkeiten und
Dateibeziehungen: lokal generiertes `graphify-out/GRAPH_REPORT.md` (wird nicht
versioniert; bei Bedarf mit Graphify neu erzeugen). Für Produktverhalten,
Abnahmekriterien und Feldsemantik: das
[Technische Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406)
und die [Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403).
Diese Seite erklärt, wie die Teile zueinander stehen.

## In einem Satz

chreisplus sammelt soziokulturelle Angebote aus fremden Quellen ein,
normalisiert sie zu vier Entitäten und veröffentlicht sie als Website — überwiegend
statisch vorgerendert, mit dauerhaftem Node-SSR für ausgewählte Routen hinter Caddy.

## Drei Teile

| Ort | Was |
|---|---|
| `core/` | Der wiederverwendbare Kern: Python-Pipeline (`core/src/chreisplus/`) und Astro-Web (`core/web/`). Soll auch für andere Städte taugen. |
| `instance-zuerich/` | Eine Stadt: `quellen/*.yml`, `kategorien.yml`, `theme.yml`, `geo/quartiere.geojson`, dazu `data/` und `state/` als Ergebnis der Läufe. |
| `core/beispiel-stadt/` | Referenzinstanz für Tests und als Vorlage für eine neue Stadt. |

Die Trennung ist der Kern der Architektur: **Was eine Stadt ausmacht, ist
Konfiguration. Was alle Städte teilen, ist Code.**

## Datenfluss

```
quellen/*.yml  →  Adapter        →  transform          →  store        →  Astro-Build
(Quellregister)   (fetch, rohe      (mapping, normalize,   (eine JSON-     (dist/client/
                   Records)          kategorien, geo,       Datei je        statisch +
                                     validate)              Eintrag)        dist/server/
                                                                               Node-SSR)
```

Ein Lauf: `uv run --project core chreisplus run --instance instance-zuerich [--force] [--dry-run]`

Adapter (`core/src/chreisplus/adapters/`): `ics` · `rss` · `jsonld` · `rest` ·
`graphql` · `crawl` · `geojson` · `manuell`. Ein Adapter liefert **rohe Records**, keine
fertigen Entitäten — die Übersetzung in das Datenmodell macht `transform/`,
gesteuert über den `mapping`-Block der Quell-YAML.

## Veröffentlichung (statisch + Node-SSR)

Der Astro-Build ist **static-first**: Hubs, Detailseiten, Exporte und
Liste/Karte-Filter ohne `zeit/` mit Treffern landen in `dist/client/`. Caddy
liefert diese Dateien direkt aus. Production lässt `CHREISPLUS_NOW` ungesetzt.
Agenda- und `zeit/`-URLs brauchen den Node-Prozess; ohne Node liefert Caddy 503.

**Dauerhaft serverseitig** (Node-Prozess, `@astrojs/node`) bleiben u. a.:

- Alle `/de/agenda/*`-URLs und Liste/Karte mit `zeit/` (keine statischen Dateien)
- Kreis-Landings unter `/de/kreis/*`
- Filter unter `/de/liste/*` und `/de/karte/*` ohne `zeit/` und ohne statischen
  Treffer (`prerender = false`)
- Meldungs-Relay `POST /de/meldung/senden/`
- Mail-Abo-Routen unter `/de/abo/*` und zugehörige Verwaltungsseiten

Caddy: statische Datei zuerst; für die betroffenen Prefixe bei Fehltreffer
`reverse_proxy` zum Node-Prozess. Details und Beispiel-Caddyfile:
[`README.md`](../README.md) → *Production* und
[`docs/deploy/caddy-node.example.caddyfile`](deploy/caddy-node.example.caddyfile).

PocketBase (`/pb/`) ist der beschreibbare Admin-/API-Pfad für Meldungen, Abos,
das Pipeline-Laufprotokoll `quellen_laeufe` und den Ein-/Aus-Schalter für Quellen
(`quellen`); Entitätsdaten und die öffentliche Website bleiben dateibasiert.
`state/quellen_aktiv.json` ist der veröffentlichte Stand des Quellenschalters.
Die öffentliche Farbpalette steht allein in `theme.yml`. Die Sammlung `saison`
bleibt aus früheren Ständen; ein Eintrag kann weiterhin einen Neuaufbau anstossen,
ändert aber keine Farben mehr.

## Medien (adapter-unabhängig)

Quellen können optional einen `media`-Block im Quellregister tragen (z. B.
ZIP-Fotoarchive). Die Anreicherung läuft **nach** dem Datentransform als
best-effort-Schritt im Runner: Fehler erzeugen Warnungen im Laufbericht und
blockieren den Import nicht. Kanonische Bilddateien liegen unter
`{instance}/data/bilder/`; der Astro-Build kopiert sie nach
`core/web/public/bilder/` für die Auslieferung. Der Medienvertrag ist
adapter-unabhängig — er hängt nicht am primären Fetch-Adapter.

## Vier Entitäten

- **Treffpunkt** — die Ortseinheit, hat Koordinaten. Was auf der Karte einen Pin ergibt.
- **Aktivität** — hat immer `start` oder `wiederholung` (RRULE nach RFC 5545). Erbt Ort und Quartier vom verknüpften Treffpunkt.
- **Ressource** — Link auf ein Angebot. Koordinaten sind optional: ohne Ort ist der Eintrag stadtweit und erscheint nicht auf der Karte; mit Koordinaten bekommt er Quartier und Pin. Ein Treffpunkt ist nicht nötig.
- **Organisation** — Hintergrund, sichtbar im Quellenverzeichnis. Nicht im primären Fokus der Oberfläche.

Kategorien für Treffpunkte, Aktivitäten und Ressourcen: `essen · machen · lernen ·
spielen · treffen`, Mehrfachzuweisung erlaubt. Eine Ressource hat zusätzlich genau
eine Ressourcenart: `raeume · material · finanzierung · wissen · unterstuetzung`.

## Ablage

```
instance-zuerich/data/<entitaet>/<quelle>/<id>.json
instance-zuerich/data/organisationen/<quelle>.json
instance-zuerich/data/bilder/…                 ← kanonische Medien (nicht versioniert)
instance-zuerich/state/…                       ← flüchtiger Zustand, getrennt
```

Eine Datei je Eintrag, kein Sammel-JSON. Der Grund steht im nächsten Abschnitt.

## Invarianten

Die sieben Regeln, gegen die am ehesten unbeabsichtigt verstossen wird:

1. **Kein Zürich- oder Datensatzname unter `core/`.** Das ist ein Abnahmekriterium, keine Stilfrage.
2. **Unterschiede zwischen Quellen gehören in die YAML, nicht in einen neuen Adapter.** Ein eigener Adapter ist nur gerechtfertigt, wenn eine Quelle etwas *tun* muss, was die anderen nicht können — Paginierung, Auth, mehrstufige Requests. Andere Feldnamen sind kein Grund.
3. **Flüchtiger Zustand nie in Entitätsdateien.** `last_seen` und Laufberichte liegen unter `state/`. Sonst stirbt Regel 4.
4. **Zwei Läufe ohne Quelländerung erzeugen einen leeren Diff.** Determinismus ist Abnahmekriterium; Caches werden über Inhalts-Hashes geschlüsselt.
5. **Koordinaten sind WGS84 (EPSG:4326).** Open Data Zürich liefert häufig LV95 (EPSG:2056). Das ist die klassische Falle.
6. **`quartier` und `kreis` werden berechnet**, per Punkt-in-Polygon gegen `geo/quartiere.geojson` — nie aus der Quelle übernommen.
7. **Medienanreicherung darf den Datenimport nie blockieren.** Ein fehlendes Bild ist eine Warnung, kein Abbruch.

## Nicht aus dem Gedächtnis beantworten

| Frage | Quelle |
|---|---|
| Hosting, Deployment | `README.md` → *Deployment* (internes Probe-Deployment zuerst). Eigener Server, Infomaniak Public Cloud, Caddy. **Kein GitHub Pages.** |
| Framework- und Paketversionen | die jeweilige `package.json` / `pyproject.toml` |
| Produktverhalten, Feldsemantik, Abnahmekriterien | Notion (Links oben) |

## Wo was steht

- `docs/superpowers/{specs,plans,handovers}/` — Ablauf `brainstorm → spec → plan → implementieren → review`.
- **Ältere Specs sind Entscheidungsprotokoll, nicht Arbeitsgrundlage.** Nur öffnen, wenn du wissen willst, *warum* etwas so ist.
