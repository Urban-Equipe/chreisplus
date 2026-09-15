# OpenData Park, Jugendtreff, Nachbarschaftshilfe – Design

**Datum:** 2026-09-15  
**Status:** freigegeben  
**Vorgänger:** [2026-09-09-opendata-treffpunkte-design.md](./2026-09-09-opendata-treffpunkte-design.md)

## 1. Ziel

Chreis+ bindet drei weitere Open-Data-POI-Layer der Stadt Zürich als
Treffpunkte an, über denselben GeoJSON-Adapter und denselben Mapping-Vertrag
wie die Quartiertreffs:

- [Park](https://data.stadt-zuerich.ch/dataset/geo_park)
- [Jugendtreff](https://data.stadt-zuerich.ch/dataset/geo_jugendtreff)
- [Nachbarschaftshilfe](https://data.stadt-zuerich.ch/dataset/geo_nachbarschaftshilfe)

Alle gültigen Features werden importiert. `publish_internet` steuert nur die
städtische Website und hat für Chreis+ keine Filterwirkung.

Es entsteht kein neuer Adapter und kein YAML-Include. Datensatzunterschiede
bleiben in drei eigenständigen Quellenkonfigurationen.

## 2. Scope-Grenze: Naherholung

[Naherholung (Zürich Tourismus)](https://data.stadt-zuerich.ch/dataset/zt_naherholung)
ist **kein** Teil dieses Arbeitspakets. Der Datensatz ist eine JSON-API
(`https://www.zuerich.com/en/api/v2/data?id=193` plus Unterkategorien),
CC BY-SA, räumlich Metropolregion, und überlappt thematisch mit `geo_park`.
Er folgt in einer eigenen Spec.

## 3. Nicht-Ziele

- kein Anschluss von `zt_naherholung`
- kein individueller Python-Adapter und kein Mapping-Include/Generator
- kein ZIP-Fotoarchiv und keine `media`-Konfiguration
- kein Ausschluss anhand von `publish_internet`
- keine neuen Keys in `kategorien.yml`
- kein `collapse_doubled_text` (bleibt spielplatzspezifisch)
- keine Erweiterung der öffentlichen GeoJSON- oder ICS-Exporte
- keine erfundenen Übersetzungen undokumentierter Codes
- keine UI-Änderungen; Detail, Liste und Karte nutzen die bestehenden
  Kontakt-, Öffnungszeiten- und Merkmale-Abschnitte

## 4. Quellenkonfigurationen

Drei Dateien unter `instance-zuerich/quellen/`, jeweils eine Kopie des
Quartiertreff-Vertrags mit eigener Identität, URL und Kategorie:

| Datei | `id` | `public_url` | Default-Kategorie | `frequenz` |
|---|---|---|---|---|
| `stadt-zuerich-park.yml` | `stadt-zuerich-park` | `https://data.stadt-zuerich.ch/dataset/geo_park` | `spielen` | `monatlich` |
| `stadt-zuerich-jugendtreff.yml` | `stadt-zuerich-jugendtreff` | `https://data.stadt-zuerich.ch/dataset/geo_jugendtreff` | `treffen` | `monatlich` |
| `stadt-zuerich-nachbarschaftshilfe.yml` | `stadt-zuerich-nachbarschaftshilfe` | `https://data.stadt-zuerich.ch/dataset/geo_nachbarschaftshilfe` | `lernen` | `monatlich` |

Gemeinsame Felder, unverändert zum Quartiertreff:

- `adapter: geojson`
- `entitaet: treffpunkt`
- `external_id: properties.poi_id`
- Organisation Name `Stadt Zürich`, Website `https://data.stadt-zuerich.ch`
- `lizenz: cc0`, `bildrechte: keine`, `aktiv: true`
- `geo.required: true` und Bounds `min_lat 47.30`, `max_lat 47.45`,
  `min_lon 8.44`, `max_lon 8.63`
- `defaults.adresse: null` (Pflichtfeld bleibt gesetzt, wenn alle
  Adresskomponenten fehlen)
- `media` fehlt

Technische Abruf-URL und öffentliche Datensatzseite bleiben getrennt. Der
Adapter nutzt die WFS-GetFeature-URL; kanonisches `source_url` und sichtbare
Quellenlinks nutzen `public_url`.

GetFeature-URLs (WFS 1.1.0, bestätigt gegen Live-WFS):

| Quelle | `url` |
|---|---|
| Park | `https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_park_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326` |
| Jugendtreff | `https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_jugendtreff_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326` |
| Nachbarschaftshilfe | `https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_nachbarschaftshilfe_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326` |

`TYPENAME`: `poi_park_view`, `poi_jugendtreff_view`, `poi_nachbarschaftshilfe_view`.

## 5. Mapping

1:1 das Quartiertreff-Mapping, ohne Spielplatz-Sonderfälle:

| Ziel | Ausdruck |
|---|---|
| `titel` | `properties.name` |
| `lat` / `lon` | `_geojson.lat` / `_geojson.lon` |
| `adresse` | `coalesce(adresse, strasse)` plus `join(plz, ort)`, Separator `", "` |
| `beschreibung` | `properties.bemerkung` mit `html_text`, `drop_null_segments` |
| `kontakt` | `www`, `mail`, `tel`, `tel2` |
| `oeffnungszeiten` | benannte Pläne «Gebäude» und «Schalter»; jedes `when` wiederholt die Wochentags-Ausdrücke |
| `merkmale` | Hindernisfreiheit (Rohcode); Behindertenparkplatz (`-1` → `Vorhanden`, `"0"` → weglassen); Infrastruktur; Betriebsferien Gebäude (`"1"` → `Ja`); Anreise ZVV |

`when` an jedem Merkmal wiederholt exakt die `werte`-Ausdrücke. Kategorien
kommen nur aus `defaults`, nicht aus dem Quellfeld `kategorie`.

Laufweg unverändert: GeoJSON-Adapter → Mapping → Quartier/Kreis aus
`geo/quartiere.geojson` → kanonisches Treffpunkt-JSON. Punkte ausserhalb der
Bounds oder ohne Point-Geometrie erzeugen ein Record-Issue. Ein kaputter
WFS- oder JSON-Body lässt die Quelle fehlschlagen wie Quartiertreff.

## 6. Tests

Keine neuen Test-Frameworks. Bestehende Open-Data-Tests werden erweitert.

**Loader** (`core/tests/test_zuerich_opendata_quellen_load.py`):

- die drei YAMLs laden ohne Netz
- gemeinsame GeoJSON-/Geo-/Lizenz-/Identitäts-Assertions gelten für alle fünf
  Open-Data-Quellen
- URL-Pfad, `public_url` und Kategorie je Quelle
- `media is None`
- `publish_internet` kommt in keiner der drei Dateien vor
- Merkmale, Kontakt, Öffnungszeiten und Adress-Ausdruck identisch zu
  Quartiertreff
- `titel` ist `properties.name` (kein `collapse_doubled_text`)

**E2E** (`core/tests/test_e2e_zuerich_opendata.py`):

- kleine Fixture-GeoJSONs unter `core/fixtures/opendata/`
  (`park.geojson`, `jugendtreff.geojson`, `nachbarschaftshilfe.geojson`)
- Produktions-YAMLs nur an der Fetch-URL auf `file:` umbiegen
- Fixtures enthalten mindestens: Point mit voller Adresse, Point ohne Adresse,
  Point mit `publish_internet: "0"`
- gültige Treffpunkte, Default-Kategorien, Import trotz
  `publish_internet: "0"`, zweiter Lauf ohne Diff
- bestehende Quartiertreff- und Spielplatz-Assertions bleiben grün

**Live-Smoke** (`core/tests/live/test_zuerich_opendata_live.py`), nur mit
`CHREISPLUS_LIVE_OPENDATA=1`:

- die drei Quellen in dieselbe temporäre Instanz aufnehmen
- konservative Record-Untergrenzen nach dem ersten erfolgreichen Live-Abruf,
  weit unter dem dann beobachteten Bestand, analog 20 / 120 bei den
  bestehenden Quellen

CI bleibt fixture-basiert und ruft keine Zürcher Dienste auf.

## 7. Abnahmekriterien

- Die drei Datensätze laufen über denselben GeoJSON-Adapter wie Quartiertreff
  und Spielplätze.
- Es existiert kein datensatzspezifischer Python-Adapter und kein
  Mapping-Include.
- Alle gültigen Features werden unabhängig von `publish_internet` importiert.
- Park → `spielen`, Jugendtreff → `treffen`, Nachbarschaftshilfe → `lernen`.
- Mapping, Geo-Bounds, CC0 und `poi_id` entsprechen dem Quartiertreff-Vertrag.
- Keine der drei Quellen konfiguriert `media`.
- `zt_naherholung` ist nicht angebunden.
- CI bleibt fixture-basiert; bestehende Open-Data-Gates bleiben grün.
