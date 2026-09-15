# GZ-Aktivitäten: Detailblock als `beschreibung`

**Datum:** 2026-09-15
**Status:** akzeptiert
**Vorgänger:**
[2026-08-31-gz-zh-quellen-design.md](./2026-08-31-gz-zh-quellen-design.md),
[2026-08-29-crawl-adapter-design.md](./2026-08-29-crawl-adapter-design.md)

## 1. Ziel

GZ-Aktivitäten übernehmen den gesamten Detailblock der Angebotsseite
(Daten, Ort, Kosten, Anmeldung, Fliesstext) als kanonisches
`beschreibung.de`. Listing-Karten auf `gz-zh.ch` enthalten diesen Text
nicht; `.entry-content` ist dort leer. Die Seite selbst lädt ihn per
`jQuery.load(<data-link> + " .partial")`.

Der Crawl-Adapter erhält dafür ein generisches, deklaratives `follow`:
nach dem Listing (und nach Enrichments) holt er nacheinander die URL
jedes Datensatzes und extrahiert Selektoren gegen das Detail-Dokument.

`lizenz` bleibt `urheberrecht-vorbehalten`. Darstellung und offene Exporte
ändern sich nicht: HTML bleibt bei höchstens 160 Graphemen, GeoJSON und
ICS lassen `beschreibung` weg.

## 2. Nicht-Ziele

- kein `follow` auf `gz-zh-standorte`
- kein `data-id`, keine Bilder, keine KI-Kurzfassung
- kein Parallel-Fetch und kein zweites Rate-Limit
- kein Lizenz-Check und keine Kürzung in `crawl.py`
- kein `core/web/`-Umbau
- kein Live-Fetch von `gz-zh.ch` in CI
- keine WordPress-REST-Anbindung (Programm-Items liegen nicht unter
  `/wp-json/wp/v2/posts`)

## 3. Warum nicht nur YAML auf dem Listing

Ein Selector `beschreibung: .entry-content` auf den Karten wäre leer.
Bestehende `enrichments` joinen **eine** Extra-Liste auf viele Records
(wie die Standort-Karte). Detailseiten sind **eine URL pro Record**.
Deshalb ein neuer Block `follow`, kein verbogenes Enrichment und kein
GZ-Hardcode in `wordpress_ajax`.

## 4. Architektur

```
Listing / wordpress_ajax
  → Enrichments (unverändert)
  → follow: GET record[follow.url] je Datensatz
  → mapping.beschreibung ← html_text(detail)
```

| Einheit | Tut | Hangt an |
|---|---|---|
| `CrawlFollow` | deklarativer Vertrag | `register/models.py`, Loader, `quelle.json` |
| `_apply_follow` | sequentiell fetchen, excluden, extrahieren, Issues | `adapters/crawl.py` |
| `::html` | Inner-HTML des ersten Treffers | bestehendes `_extract_field` |
| `html_text` | Markup → Klartextzeilen | bestehendes Mapping |
| `gz-zh.yml` | Follow + Mapping für den Detailblock | `instance-zuerich/quellen/` |

Shared Core importiert `instance-zuerich` nicht und hardcodiert weder
`gz-zh` noch `.partial`.

`robots.txt` von `gz-zh.ch` erlaubt die Detailpfade (`Disallow` nur
`/wp/wp-admin/`, Ajax bleibt erlaubt). `rate_limit_seconds: 1` gilt
unverändert; bei rund 1000 Angeboten sind das grob 17 Minuten extra
pro Tageslauf.

## 5. YAML-Vertrag

`follow` ist optional und nur bei `adapter: crawl` gültig. Andere Adapter
mit `follow` sind schema-ungültig (gleiche `else`-Sperre wie
`enrichments`).

Pflichtfelder: `url`, `selectors`, `required`. Optional: `exclude`.

```yaml
follow:
  url: url
  selectors:
    detail: ".partial::html"
  exclude:
    - .social-bookmark-icons
  required: false
mapping:
  beschreibung:
    path: detail
    transform: html_text
```

- `url`: Name eines Feldes im Listing-Record. Bei GZ ist das `url` aus
  `::attr(data-link)` (bereits absolut gejoint).
- `selectors`: CSS gegen das **Dokument** der Detailseite. Mindestens ein
  Eintrag. Derselbe Dialekt wie Listing/Enrichment, plus `::html`.
- `exclude`: Liste nicht-leerer CSS-Selektoren. Vor jeder Extraktion
  werden alle Treffer aus dem geparsten Baum entfernt. Reihenfolge der
  Liste ist unerheblich. Fehlt der Key oder ist die Liste leer, wird
  nichts entfernt.
- `required`: Aggregat-Wächter, kein Per-Record-Flag.

Follow schreibt nur, wenn das Zielfeld auf dem Record `None` ist. Liegt
bereits ein anderer nicht-`None`-Wert, bleibt der Listing-Wert stehen und
es gibt `follow_conflict` (analog `enrichment_conflict`). GZ verwendet
den neuen Key `detail`, der im Listing nicht vorkommt.

`gz-zh.yml` erhält genau den Block oben. `frequenz: taeglich` und
`lizenz: urheberrecht-vorbehalten` bleiben.

## 6. Extraktion

`::html` gehört in `_extract_field`, damit Listing, Enrichment und Follow
denselben Dialekt haben. GZ nutzt ihn nur in `follow`.

Regeln:

- Suffix `::html` (optional Whitespace danach), analog `::attr(name)`.
- `::html` und `::attr` am selben Selector sind ungültig → Quelle failed.
- Inner-HTML des **ersten** Treffers, Enden strippen, innere Whitespace
  und Tags unverändert. Kein Match oder leerer String nach Strip → `None`.
- Ohne Suffix bleibt das heutige Kollabieren auf eine Textzeile.

Follow parst die geholte Seite einmal, wendet `exclude` an, extrahiert
dann jedes Selector-Feld gegen den Dokumentbaum (nicht gegen
`item_selector`). Ungültiges CSS in `selectors` oder `exclude` wirft wie
bisher; die Quelle failed als Konfigurationsfehler.

## 7. Fehlerbehandlung

`follow` fängt Fetch-Fehler **pro Record**. Ein gescheiterter Detail-GET
kippt nicht die ganze Quelle.

| Ereignis | Quelle | Record |
|---|---|---|
| Record ohne nutzbare Follow-URL (fehlt, leer, nur Whitespace) | weiter | `follow_missing` (`warn`) |
| `get_payload` scheitert (4xx außer 429 nach HTTP-Policy, Timeout, `OSError`, `PermissionError`, fehlende `file:`-Datei, erschöpfte 5xx/429-Retries) | weiter | `follow_failed` (`warn`) |
| Seite gelesen, Selector trifft nicht oder `::html` leer | weiter | Feld `null`, keine Extra-Warnung |
| Ungültiges CSS / `::html` plus `::attr` | **failed** | Konfiguration |
| `required: true`, es gibt mindestens einen Record mit nutzbarer URL, und **keine** Follow-Seite wurde erfolgreich gelesen | **failed** vor Upsert | analog Enrichment-Aggregat |
| `required: false` (GZ) | ok auch bei 0 Erfolgen | nur Record-Warnungen |
| Leeres Listing | ok, Follow ist No-Op | `required` greift nicht |

Erfolgreich gelesen = `get_payload` lieferte Bytes und der HTML-Parse
lief durch. Ein Selector-Miss zählt trotzdem als erfolgreicher Fetch.

Issues nutzen die bestehende `external_id` (`upsert_key(source_id, …)`
über `external_id_path`), nicht die Follow-URL als Join-Key.
`fields` ist das Tupel der Follow-Selector-Keys.
Meldungen:

- `follow_missing`: `no follow url on the primary record`
- `follow_failed`: `follow page could not be fetched`
- `follow_conflict`: `follow values conflict with the primary record`

Listing-Fehler (Ajax, Robots der Listing-URL, Pagination) bleiben fatal.

## 8. Darstellung

Karten und Detail-HTML zeigen weiter höchstens 160 Grapheme, ohne
Auslassungspunkte. Weil `beschreibung` mit Daten/Ort/Kosten beginnt, ist
der Fliesstext auf der Karte oft nicht sichtbar. Das ist die gewählte
Bedeutung von «ganzer Detailblock», kein Bug dieses Slices.

Share-Links gehören nicht in den Block; `exclude: [.social-bookmark-icons]`
entfernt sie vor `::html`.

## 9. Tests und Fixtures

Kein Netz auf `gz-zh.ch`. `file:` und derselbe HTTP-Mock wie der
bestehende Crawl-Adapter.

1. **Schema/Loader:** Crawl-YAML mit `follow` lädt; ICS mit `follow` ist
   ungültig; `url` / `selectors` / `required` sind Pflicht; `exclude`
   optional; leeres `selectors` ungültig.
2. **`::html`:** Text-Selector kollabiert weiter; `::html` liefert Markup
   inkl. Tags.
3. **Adapter-Unit:** Listing-Record plus Detail-Fixture → `detail`
   enthält Inner-HTML von `.partial` ohne Share-Markup. Zweiter Record
   ohne URL → `follow_missing`. Fetch-Fehler → `follow_failed`,
   Listing-Felder bleiben. `required: true` und null erfolgreiche Follows
   bei vorhandener URL → `ValueError`. `required: false` bei null
   Erfolgen → Batch ok.
4. **Konflikt:** Listing hat `detail` schon gesetzt, Follow liefert
   anderen Wert → Listing bleibt, `follow_conflict`.
5. **E2E GZ:** Die Listing-Fixture setzt `data-link` auf `file:`-Pfade,
   die `/gz-<slug>/` im Pfad behalten, damit `treffpunkt_id` stabil
   bleibt, z. B. `file:gz-oerlikon/angebote/yoga.html`. Zwei Mini-Seiten
   mit `.partial` (Daten, Ort, Kosten, Anmeldung, Fliesstext,
   `.social-bookmark-icons`). Nach `run` enthält `beschreibung.de`
   z. B. `gratis` und den Fliesstext, nicht `Facebook`. Zweiter
   `--force`-Lauf bleibt byte-identisch.
6. **Loader `gz-zh.yml`:** `follow.url == "url"`, Selector
   `.partial::html`, `exclude == (".social-bookmark-icons",)`,
   `required is False`, `mapping.beschreibung` wie oben.

`beispiel-stadt` bleibt ohne `follow`.

## 10. Dateien

| Pfad | Änderung |
|---|---|
| `core/schemas/quelle.json` | `follow`-Objekt; in der Nicht-Crawl-`else`-Sperre |
| `core/src/chreisplus/register/models.py` | `CrawlFollow`; `Source.follow` |
| `core/src/chreisplus/register/loader.py` | `follow` durchreichen |
| `core/src/chreisplus/adapters/crawl.py` | `::html`, `exclude`, `_apply_follow` |
| `core/tests/adapters/test_crawl.py` | Follow- und `::html`-Units |
| `core/tests/register/test_loader.py` | Schema-Fälle |
| `core/tests/test_zuerich_gz_quellen_load.py` | Live-YAML-Vertrag |
| `core/tests/test_e2e_gz_zh.py` plus Fixtures | Detailseiten, Mapping, Idempotenz |
| `instance-zuerich/quellen/gz-zh.yml` | `follow` + `mapping.beschreibung` |

## 11. Follow-ups (nicht dieser Slice)

- `data-id` und Bildrechte der Detailseiten
- `follow` für GZ-Treffpunkt-Kurztexte
- Prosa-first-`beschreibung` (Karten würden dann den Fliesstext zeigen)
- Parallel-Fetch
