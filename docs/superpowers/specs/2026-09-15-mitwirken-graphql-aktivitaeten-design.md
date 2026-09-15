# Mitwirken-Aktivitäten über GraphQL – Design

**Datum:** 2026-09-15  
**Status:** zur Prüfung  
**Vokabular:** Aktivität und Treffpunkt. Decidim-«Meetings» sind die
Quellbezeichnung, auf Chreis+ werden sie Aktivitäten.

## 1. Ziel

Chreis+ bindet die öffentlichen Meetings von
[Mitwirken an Zürichs Zukunft](https://mitwirken.stadt-zuerich.ch/meetings)
als Aktivitäten an. Abruf über die Decidim-GraphQL-API
(`https://mitwirken.stadt-zuerich.ch/api`), Abbildung über einen neuen
generischen Adapter `graphql` und eine Quellen-YAML.

Nach diesem Slice:

1. Ein Adapter `graphql` holt JSON per POST, flacht Records entlang
   `records_path` und respektiert denselben HTTP-Vertrag wie `get`/`post`.
2. `instance-zuerich/quellen/stadt-zuerich-mitwirken.yml` importiert alle
   öffentlichen Meetings (inkl. vergangener und Online-Termine).
3. Titel und Beschreibung kommen auf Deutsch
   (`translation(locale: "de")`).
4. CI läuft offline gegen ein gekürztes GraphQL-Fixture. Zwei aufeinanderfolgende
   `--force`-Läufe über unveränderte Fixtures lassen `data/` für diese Quelle
   byte-identisch.

Live-Recon (2026-09-15): 183 Meetings, deckungsgleich mit der HTML-Liste
«Alle» (`filter[with_any_date]=all`). Assemblies und Conferences sind leer.
`privateMeeting` und `withdrawn` kommen in der öffentlichen API nicht vor.

## 2. Warum nicht ICS

Der Kalender `https://mitwirken.stadt-zuerich.ch/meetings/calendar` passt zum
bestehenden `ics`-Adapter. Mit `filter[with_any_date]=all` liefert er 185
VEVENTs; HTML-Liste und GraphQL haben 183 Meetings. `?locale=de`, `/de/…` und
`Accept-Language` ändern den ICS-Text nicht. Meeting 1169 heisst im ICS
`Participation status`, in GraphQL und auf der HTML-Detailseite
`Mitwirkungsstand`. Deutsch ist Pflicht, deshalb ICS raus.

## 3. Nicht-Ziele

- kein ICS-Fallback und kein Crawl der Meetings-HTML
- kein Decidim-spezifischer Python-Adapter und keine Erweiterung von `rest`
- kein GraphQL-`variables`-Feld, keine Introspection, kein Auth
- keine Assemblies, Conferences oder Initiativen
- kein `kategorien_mapping`, keine Bilder, keine Treffpunkt-Verknüpfung
- kein Nachladen fehlender Koordinaten, keine Geokodierung aus der Adresse
- kein Parsen von `Crawl-delay` in `robots.txt`
- keine UI-Änderungen in `core/web/`
- kein Live-Mitwirken als CI-Gate
- Cursor-Pagination über mehrere Requests (Guard statt Loop)

## 4. Architektur

| Einheit | Tut | Aufruf | Abhängigkeit |
|---|---|---|---|
| `http.post_json` | JSON-POST, gleicher UA/Timeout/Retry/robots/Rate-Limit wie `get` | GraphQL-Adapter | stdlib |
| `adapters/graphql.py` | POST oder `file:`, `data` prüfen, `hasNextPage`-Guard, Flatten | Registry | `http.py`, `files.py` |
| Quelle YAML | Query, `records_path`, Mapping, Lizenz, Geo-Bounds | Runner | Register |
| Mapping + `html_text` | unverändert | Pipeline | bestehend |
| `prepare_source_geo` | Bounds, `required: false` | Pipeline | bestehend |

Datenfluss:

```
POST https://mitwirken.stadt-zuerich.ch/api
  {"query": "<YAML query>"}
→ JSON { data, errors? }
→ verlangen: data ist ein Objekt (nicht null)
→ GraphQL-errors bei vorhandenem data: ignorieren
→ irgendein pageInfo.hasNextPage true → Quelle failed
→ records_path flatten → list[dict]
→ map_record → geo (optional) → Quartier → Aktivitäts-JSON
→ delete_missing für IDs, die die API nicht mehr liefert
```

`file:` liest das Fixture als fertige GraphQL-Antwort (Objekt mit `data`).
Kein GET auf die Live-API: `read_payload` bleibt für `https:` ein GET und
ist für diesen Adapter der falsche Weg.

## 5. Adaptervertrag

### 5.1 Register

`quelle.json`:

- `adapter`-Enum um `graphql` erweitern.
- Neue optionale Felder `query` (string, minLength 1) und `records_path`
  (string, minLength 1, Punktpfad ohne führendes `data.`).
- Zwei `if`/`then` neben der bestehenden Crawl-Regel (kein `else`, das
  GraphQL und Crawl gegenseitig ausschliesst):
  - `adapter == crawl` → `item_selector` und `selectors` Pflicht (unverändert).
  - `adapter == graphql` → `query` und `records_path` Pflicht.
- `adapter != crawl` → Crawl-Felder `item_selector`, `selectors`,
  `pagination`, `enrichments` verboten (unverändert; gilt auch für GraphQL).
- `adapter != graphql` → `query` und `records_path` verboten.

`Source` und Loader tragen `query` und `records_path` (beide `None`, wenn der
Adapter ein anderer ist).

### 5.2 HTTP

`post_json(url, payload: dict, http=None) -> bytes`:

- Body `json.dumps(payload)` (UTF-8, keine unnötige Pretty-Print-Abhängigkeit
  für die Wire-Bytes; Standard-`json.dumps` reicht).
- Header `Content-Type: application/json` und `User-Agent` wie `get`.
- robots, Rate-Limit, Retries auf 429/5xx identisch zu `_http_post`.
- Form-`post` für WordPress bleibt unverändert.

### 5.3 Fetch

1. `file:` → Bytes aus dem Fixture; `http(s):` → `post_json(url, {"query": source.query})`.
2. JSON-Objekt parsen. Anderer Typ → Exception (Quelle failed).
3. `data = payload["data"]`. Fehlt der Key oder ist `data` `null`/kein dict →
   Exception. Top-Level-`errors` allein failen nicht.
4. Tiefe Suche in `data`: existiert ein dict `pageInfo` mit
   `hasNextPage is True` → Exception
   (`GraphQL connection is truncated (hasNextPage)`).
5. Records = Flatten von `data` entlang `records_path` (siehe §5.4).
6. Rückgabe: Liste von dicts, wie `rest.fetch`. Keine Adapter-Issues;
   Geo-Warnungen entstehen downstream.

### 5.4 `records_path`

Punktpfad, Listen werden automatisch flach. Kein JSONPath-Paket.

Start: `[data]`. Für jedes Pfadsegment:

- Für jeden aktuellen Knoten, der ein dict ist und den Key besitzt:
  - Wert ist `None`: überspringen.
  - Wert ist eine Liste: jedes Element, das nicht `None` ist, anhängen.
  - sonst: den Wert anhängen.
- Anderer Knotentyp: überspringen.

Ergebnis: nur dicts behalten. Andere Endwerte verwerfen.

Beispiel: `participatoryProcesses.components.meetings.nodes` sammelt alle
Meeting-Knoten, auch wenn `components` `null`-Einträge und Nicht-Meetings
ohne `meetings` enthält.

Leere Ergebnisliste ist gültig (`zero_records`, keine Deletes).

## 6. Mitwirken-Quelle

Datei: `instance-zuerich/quellen/stadt-zuerich-mitwirken.yml`

| Feld | Wert |
|---|---|
| `id` | `stadt-zuerich-mitwirken` |
| `name` | Mitwirken an Zürichs Zukunft |
| `organisation.name` | Stadt Zürich |
| `organisation.website` | `https://mitwirken.stadt-zuerich.ch` |
| `adapter` | `graphql` |
| `url` | `https://mitwirken.stadt-zuerich.ch/api` |
| `public_url` | `https://mitwirken.stadt-zuerich.ch/meetings` |
| `frequenz` | `taeglich` |
| `entitaet` | `aktivitaet` |
| `external_id` | `id` |
| `records_path` | `participatoryProcesses.components.meetings.nodes` |
| `lizenz` | `cc-by-sa` |
| `bildrechte` | `keine` |
| `aktiv` | `true` |
| `defaults.kategorien` | `[machen]` |
| `geo.required` | `false` |
| `geo.bounds` | `min_lat 47.30`, `max_lat 47.45`, `min_lon 8.44`, `max_lon 8.63` |

Lizenz: Footer `rel="license"` auf
[CC BY-SA 4.0](http://creativecommons.org/licenses/by-sa/4.0/) und
Nutzungsbedingungen («soweit nichts anderes angegeben»). Namensnennung über
Organisation, `source`/`source_url` und `weblokalisierung`. Kein neues
Attribution-UI.

Query, fest in der YAML, Locale inline, Pagination-Guard inklusive:

```graphql
{
  participatoryProcesses {
    components {
      ... on Meetings {
        meetings(first: 100) {
          pageInfo { hasNextPage }
          nodes {
            id
            title { translation(locale: "de") }
            description { translation(locale: "de") }
            startTime
            endTime
            address
            coordinates { latitude longitude }
            url
          }
        }
      }
    }
  }
}
```

`first: 100` ist Absicht: Live hatte keine Connection mit `hasNextPage`.
Wächst eine Connection darüber, failt die Quelle bewusst statt still
abzuschneiden.

### 6.1 Mapping

| Ziel | Ausdruck |
|---|---|
| `titel` | `title.translation` |
| `beschreibung` | `{ path: description.translation, transform: html_text }` |
| `start` | `startTime` |
| `ende` | `endTime` |
| `weblokalisierung` | `url` |
| `adresse` | `address` |
| `lat` | `coordinates.latitude` |
| `lon` | `coordinates.longitude` |

`startTime`/`endTime` sind ISO-8601 mit Offset; die Pipeline übernimmt den
String. `normalize` wickelt `titel`/`beschreibung`-Strings in `{de: …}`.
Leere Beschreibung fällt wie üblich auf `null`.

Online ohne Adresse bleibt gültig über `weblokalisierung`. Fehlende,
unvollständige, nicht-finite, `0,0`- oder out-of-bounds-Koordinaten:
`prepare_source_geo` leert `lat`/`lon` und warnt; der Record bleibt.
`geo.required: false` failt die Quelle nicht, wenn kein Punkt auflöst.

GraphQL kann `coordinates.latitude` trotz Non-Null-Schema als `null`
liefern. Die API gibt dann `errors` plus `coordinates: null` am Meeting.
Das ist der Normalfall für ein paar Records, kein Source-Fail.

## 7. Fehlerbehandlung

| Fall | Wirkung |
|---|---|
| HTTP-Fehler, Timeout, robots verbietet `/api` | Quelle `failed`, Disk unberührt |
| JSON kein Objekt, kein/`null` `data` | Quelle `failed` |
| `errors` bei vorhandenem `data` | weiter |
| `hasNextPage: true` irgendwo unter `data` | Quelle `failed` |
| 0 Records | `zero_records`, keine Deletes |
| Record ohne nutzbare `id` | Record-Fehler, Rest importieren |
| Record ohne `titel` oder `start` nach Mapping | Validierung failt den Record, Rest importieren |
| Geo-Probleme | Warnung, Record bleibt ohne Punkt |

Kein Soft-Fail auf eine Teilmenge der Prozesse.

## 8. Tests

Keine neuen Frameworks. Alles offline.

**HTTP** (`core/tests/adapters/test_http_post.py` oder benachbarte Datei):
`post_json` sendet JSON-Body und `Content-Type: application/json`; UA wie
bestehende POST-Tests.

**Adapter** (`core/tests/adapters/test_graphql.py`) gegen Fixtures:

- verschachtelte Prozesse, `null`-Komponenten, zwei Meeting-dicts → zwei
  Records in Reihenfolge des Flatten
- Payload mit `errors` und `data` → trotzdem Records
- `data: null` oder fehlendes `data` → Exception
- irgendein `pageInfo.hasNextPage: true` → Exception
- `file:`-URL ohne Netz

**Register** (`core/tests/test_zuerich_mitwirken_quellen_load.py`): YAML lädt
ohne Netz; Assertions auf `adapter`, `query` enthält
`translation(locale: "de")` und `pageInfo`, `records_path`, `lizenz ==
cc-by-sa`, `defaults.kategorien == ["machen"]`, `geo.required is False`,
Bounds wie Open-Data.

**E2E** (`core/tests/test_e2e_zuerich_mitwirken.py`): Quelle auf
`file:mitwirken-api.json` umbiegen, `--force`.

- Meeting mit deutschem Titel, `html_text`-Beschreibung (keine Tags),
  `start`/`ende`, URL, Adresse, Koordinaten in den Bounds
- Meeting ohne `coordinates` bleibt ohne `lat`/`lon`
- Meeting mit `0,0` hat nach Geo keine Koordinaten
- zweiter `--force`-Lauf: kein `git diff` unter der Aktivitäts-Quelle

Das Fixture ist eine gekürzte GraphQL-Antwort (wenige Prozesse, die drei
Geo-Fälle), kein Mitschnitt der 183 Live-Meetings.

Schema-Tests, die das Adapter-Enum auflisten, um `graphql` ergänzen.

## 9. Dateien

| Pfad | Änderung |
|---|---|
| `core/src/chreisplus/adapters/http.py` | `post_json` |
| `core/src/chreisplus/adapters/graphql.py` | neu |
| `core/src/chreisplus/adapters/registry.py` | `graphql` registrieren |
| `core/src/chreisplus/register/models.py` | `query`, `records_path` |
| `core/src/chreisplus/register/loader.py` | Felder laden |
| `core/schemas/quelle.json` | Enum + Felder + if/then |
| `instance-zuerich/quellen/stadt-zuerich-mitwirken.yml` | neu |
| `core/fixtures/mitwirken-api.json` | gekürzte GraphQL-Antwort |
| `core/tests/…` | HTTP, Adapter, Loader, E2E |

`core/web/` nicht anfassen. Branch: `feat/mitwirken-graphql` von `main`.
