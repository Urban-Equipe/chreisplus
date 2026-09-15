# OpenData Park, Jugendtreff, Nachbarschaftshilfe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Drei weitere Zürcher Geoportal-POI-Layer (Park, Jugendtreff, Nachbarschaftshilfe) als Treffpunkte über den bestehenden GeoJSON-Adapter und den Quartiertreff-Mapping-Vertrag anbinden.

**Architecture:** Kein neuer Adapter. Drei eigenständige YAML-Quellen unter `instance-zuerich/quellen/` kopieren den Quartiertreff-Vertrag (WFS-GeoJSON, `poi_id`, Kontakt, Öffnungszeiten, Merkmale). Fixture-GeoJSONs und Erweiterungen der bestehenden Loader-, E2E- und Live-Tests sichern den Vertrag. `zt_naherholung` bleibt unberührt.

**Tech Stack:** Python 3.12, bestehender `geojson`-Adapter, YAML-Quellenvertrag, pytest, `uv`.

## Global Constraints

- Kein Zürich- oder Datensatzname unter `core/src/chreisplus/`.
- Kein individueller Python-Adapter und kein YAML-Include/Generator.
- `publish_internet` hat keine Filterwirkung und kommt in keiner der drei YAMLs vor.
- Keine `media`-Konfiguration an den drei neuen Quellen.
- Park → `spielen`, Jugendtreff → `treffen`, Nachbarschaftshilfe → `lernen`.
- Mapping, Geo-Bounds, CC0, `poi_id` und Öffnungszeiten/Merkmale entsprechen `stadt-zuerich-quartiertreff.yml`.
- Kein `collapse_doubled_text`.
- CI verwendet nur lokale Fixtures; der Live-Test bleibt opt-in (`CHREISPLUS_LIVE_OPENDATA=1`).
- `kategorien.yml` und die öffentlichen GeoJSON-/ICS-Exporte bleiben unverändert.
- `zt_naherholung` wird nicht angebunden.
- Bestehende uncommittete Dateien ausserhalb der in einer Aufgabe genannten Pfade bleiben unberührt.
- Arbeit auf Branch `feat/opendata-park-jugendtreff-nachbarschaftshilfe` (isoliertes Worktree, siehe Task 1).
- Schlägt `git` mit Xcode-Lizenzfehler fehl: Commit-Steps überspringen, Dateien liegen lassen, in der Task-Notiz den Fehler zitieren.

---

## File Map

- `instance-zuerich/quellen/stadt-zuerich-park.yml`
- `instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml`
- `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml`
- `core/fixtures/opendata/park.geojson`
- `core/fixtures/opendata/jugendtreff.geojson`
- `core/fixtures/opendata/nachbarschaftshilfe.geojson`
- `core/tests/test_zuerich_opendata_quellen_load.py`
- `core/tests/test_e2e_zuerich_opendata.py`
- `core/tests/live/test_zuerich_opendata_live.py`
- `docs/superpowers/specs/2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md` (Status + festgeschriebene TYPENAME)

Nicht anfassen: Adapter, Schemas, Web-UI, `kategorien.yml`, Spielplatz-Medienpfad.

---

### Task 1: Branch, Worktree, WFS-TYPENAME

**Files:**
- Create: git branch `feat/opendata-park-jugendtreff-nachbarschaftshilfe`
- Modify later (Task 5): Spec-Status und TYPENAME-Zeilen

**Interfaces:**
- Produces: Arbeitsverzeichnis auf dem Feature-Branch; drei bestätigte `TYPENAME`-Strings für die GetFeature-URLs
- Consumes: Spec-Hypothese `poi_park_view`, `poi_jugendtreff_view`, `poi_nachbarschaftshilfe_view`

- [ ] **Step 1: Isolation prüfen**

```bash
GIT_DIR=$(cd "$(git rev-parse --git-dir)" 2>/dev/null && pwd -P)
GIT_COMMON=$(cd "$(git rev-parse --git-common-dir)" 2>/dev/null && pwd -P)
BRANCH=$(git branch --show-current)
git rev-parse --show-superproject-working-tree 2>/dev/null || true
echo "GIT_DIR=$GIT_DIR GIT_COMMON=$GIT_COMMON BRANCH=$BRANCH"
```

Expected: `GIT_DIR == GIT_COMMON` im normalen Checkout `main` (oder dem aktuellen Integrationsbranch). Bei Xcode-Lizenzfehler: `DEVELOPER_DIR` nicht setzen; Nutzer hinweisen und im aktuellen Verzeichnis fortfahren.

- [ ] **Step 2: Worktree anlegen**

Kein natives `EnterWorktree` vorhanden. Fallback:

```bash
git check-ignore -q .worktrees || echo ".worktrees/" >> .gitignore
mkdir -p .worktrees
git worktree add .worktrees/opendata-park-jugendtreff-nachbarschaftshilfe -b feat/opendata-park-jugendtreff-nachbarschaftshilfe
cd .worktrees/opendata-park-jugendtreff-nachbarschaftshilfe
```

Wenn `.gitignore` neu `.worktrees/` enthält, zuerst nur diese Ignore-Zeile committen. Weiterarbeiten nur im Worktree-Pfad.

- [ ] **Step 3: TYPENAME gegen Live-WFS festschreiben**

```bash
for layer in Park Jugendtreff Nachbarschaftshilfe; do
  echo "===== $layer caps ====="
  curl -sS -A "chreisplus/opendata" --max-time 30 \
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/${layer}?SERVICE=WFS&REQUEST=GetCapabilities&VERSION=1.1.0" \
    | python3 -c "import sys,re; xml=sys.stdin.read(); print('bytes',len(xml));
print('\n'.join(re.findall(r'<Name>([^<]*poi[^<]*)</Name>', xml, re.I)[:20]))"
done
```

Für jeden Layer GetFeature mit dem gefundenen `Name` (sonst Hypothese) versuchen:

```bash
# Park-Beispiel; TYPENAME ersetzen, sobald Capabilities ihn nennen
curl -sS -o /tmp/park.geojson -w '%{http_code} %{size_download}\n' --max-time 60 \
  'https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_park_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326'
python3 -c "import json; d=json.load(open('/tmp/park.geojson')); print(d['type'], len(d['features']), d['features'][0]['properties'].get('poi_id'))"
```

Dasselbe für `Jugendtreff` / `poi_jugendtreff_view` und `Nachbarschaftshilfe` / `poi_nachbarschaftshilfe_view`.

Expected: HTTP 200, `FeatureCollection`, Features mit `properties.poi_id` und Point-Koordinaten `[lon, lat]`.

Wenn der WFS weiterhin HTTP 500 liefert: Hypothesen-TYPENAME unverändert in Task 2 verwenden; Live-Task (Task 4) ausführen, aber bei Skip/500 die Floors nicht als Beweis werten. Fixture-Tests bleiben die Abnahme.

- [ ] **Step 4: Baseline-Tests im Worktree**

```bash
cd core && uv run pytest -q tests/test_zuerich_opendata_quellen_load.py tests/test_e2e_zuerich_opendata.py
```

Expected: PASS (bestehende Quartiertreff-/Spielplatz-Gates).

---

### Task 2: Loader-Vertrag und drei Quellen-YAMLs

**Files:**
- Modify: `core/tests/test_zuerich_opendata_quellen_load.py`
- Create: `instance-zuerich/quellen/stadt-zuerich-park.yml`
- Create: `instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml`
- Create: `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml`

**Interfaces:**
- Consumes: `load_quelle_file(path: Path) -> Source` und das Quartiertreff-Mapping
- Produces: drei `Source`-Dokumente mit `adapter=="geojson"`, `media is None`, den GetFeature-URLs aus Task 1

- [ ] **Step 1: Failing Loader-Tests schreiben**

In `core/tests/test_zuerich_opendata_quellen_load.py` die drei Pfade und URLs ergänzen. `TYPENAME` durch das in Task 1 bestätigte Token ersetzen, falls es abweicht.

```python
PARK = INSTANCE / "quellen" / "stadt-zuerich-park.yml"
JUGENDTREFF = INSTANCE / "quellen" / "stadt-zuerich-jugendtreff.yml"
NACHBARSCHAFTSHILFE = INSTANCE / "quellen" / "stadt-zuerich-nachbarschaftshilfe.yml"

PARK_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_park_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
JUGENDTREFF_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_jugendtreff_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
NACHBARSCHAFTSHILFE_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_nachbarschaftshilfe_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
```

`test_both_zuerich_opendata_sources_load_without_network` umbenennen oder erweitern, sodass die Schleife über alle fünf Quellen läuft:

```python
OPENDATA_QUELLEN = (QUARTIERTREFF, SPIELPLAETZE, PARK, JUGENDTREFF, NACHBARSCHAFTSHILFE)


def test_all_zuerich_opendata_sources_load_without_network():
    quartiertreff = load_quelle_file(QUARTIERTREFF)
    spielplaetze = load_quelle_file(SPIELPLAETZE)
    park = load_quelle_file(PARK)
    jugendtreff = load_quelle_file(JUGENDTREFF)
    nachbarschaftshilfe = load_quelle_file(NACHBARSCHAFTSHILFE)

    for source in (
        quartiertreff,
        spielplaetze,
        park,
        jugendtreff,
        nachbarschaftshilfe,
    ):
        assert source.adapter == "geojson"
        assert source.entitaet == "treffpunkt"
        assert source.aktiv is True
        assert source.frequenz == "monatlich"
        assert source.lizenz == "cc0"
        assert source.external_id_path == "properties.poi_id"
        assert source.mapping["lat"] == "_geojson.lat"
        assert source.mapping["lon"] == "_geojson.lon"
        assert source.geo is not None
        assert source.geo.required is True
        assert source.geo.bounds.min_lat == 47.30
        assert source.geo.bounds.max_lat == 47.45
        assert source.geo.bounds.min_lon == 8.44
        assert source.geo.bounds.max_lon == 8.63

    assert park.id == "stadt-zuerich-park"
    assert park.url == PARK_URL
    assert park.public_url == "https://data.stadt-zuerich.ch/dataset/geo_park"
    assert park.media is None
    assert park.bildrechte == "keine"

    assert jugendtreff.id == "stadt-zuerich-jugendtreff"
    assert jugendtreff.url == JUGENDTREFF_URL
    assert jugendtreff.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_jugendtreff"
    )
    assert jugendtreff.media is None

    assert nachbarschaftshilfe.id == "stadt-zuerich-nachbarschaftshilfe"
    assert nachbarschaftshilfe.url == NACHBARSCHAFTSHILFE_URL
    assert nachbarschaftshilfe.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_nachbarschaftshilfe"
    )
    assert nachbarschaftshilfe.media is None
```

Parametrisierung und gemeinsame Mapping-Tests auf die Quartiertreff-Klone erweitern:

```python
@pytest.mark.parametrize(
    ("path", "kategorie"),
    [
        (QUARTIERTREFF, "treffen"),
        (SPIELPLAETZE, "spielen"),
        (PARK, "spielen"),
        (JUGENDTREFF, "treffen"),
        (NACHBARSCHAFTSHILFE, "lernen"),
    ],
)
def test_address_is_composed_generically_and_stays_a_present_field(path, kategorie):
    source = load_quelle_file(path)
    assert source.mapping["adresse"] == ADDRESS_EXPRESSION
    assert source.defaults == {"kategorien": [kategorie], "adresse": None}


def test_only_the_playground_titles_are_folded():
    for path in (QUARTIERTREFF, PARK, JUGENDTREFF, NACHBARSCHAFTSHILFE):
        assert load_quelle_file(path).mapping["titel"] == "properties.name"
    assert load_quelle_file(SPIELPLAETZE).mapping["titel"] == {
        "path": "properties.name",
        "transform": "collapse_doubled_text",
    }


QUARTIERTREFF_FAMILY = (QUARTIERTREFF, PARK, JUGENDTREFF, NACHBARSCHAFTSHILFE)


def test_kontakt_and_beschreibung_come_from_shared_source_fields():
    for path in (*QUARTIERTREFF_FAMILY, SPIELPLAETZE):
        source = load_quelle_file(path)
        assert source.mapping["kontakt"]["object"] == {
            "website": "properties.www",
            "email": "properties.mail",
            "telefonnummern": {"list": ["properties.tel", "properties.tel2"]},
        }
        assert source.mapping["beschreibung"] == {
            "path": "properties.bemerkung",
            "transform": TEXT_CLEANUP,
        }


def test_every_weekday_field_is_mapped_and_guards_its_own_schedule():
    for path in (*QUARTIERTREFF_FAMILY, SPIELPLAETZE):
        source = load_quelle_file(path)
        schedules = source.mapping["oeffnungszeiten"]["list"]
        assert len(schedules) == len(BEREICHE)
        for schedule, (label, bereich) in zip(schedules, BEREICHE, strict=True):
            fields = schedule["object"]
            assert fields["bezeichnung"]["object"]["de"]["const"] == label
            expected = {
                tag: f"properties.oeffnungszeiten_{bereich}_{kurz}"
                for tag, kurz in WEEKDAYS
            }
            assert fields["wochentage"]["object"] == expected
            assert set(schedule["when"]) == set(expected.values())
```

In `test_zuerich_catalogue_values_map_onto_generic_merkmale_groups` nach dem Quartiertreff-Assert:

```python
    for path in (PARK, JUGENDTREFF, NACHBARSCHAFTSHILFE):
        assert merkmale(load_quelle_file(path)) == quartiertreff
```

`test_every_merkmal_guard_repeats_its_own_value_expression` und `test_publish_internet_never_filters_either_source` über `OPENDATA_QUELLEN` laufen lassen. Test umbenennen:

```python
def test_publish_internet_never_filters_any_opendata_source():
    for path in OPENDATA_QUELLEN:
        assert "publish_internet" not in path.read_text(encoding="utf-8")
```

- [ ] **Step 2: Tests ausführen, Failure prüfen**

```bash
cd core && uv run pytest -q tests/test_zuerich_opendata_quellen_load.py
```

Expected: FAIL, Datei nicht gefunden (`stadt-zuerich-park.yml` oder `FileNotFoundError` in `load_quelle_file`).

- [ ] **Step 3: Drei YAMLs aus Quartiertreff erzeugen**

```bash
cp instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml \
   instance-zuerich/quellen/stadt-zuerich-park.yml
cp instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml \
   instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml
cp instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml \
   instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml
```

In `stadt-zuerich-park.yml` **nur** die Kopfzeilen und Defaults ersetzen (Mapping-Block unverändert lassen):

```yaml
id: stadt-zuerich-park
name: Parkanlagen Stadt Zürich
url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_park_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326
public_url: https://data.stadt-zuerich.ch/dataset/geo_park
defaults:
  kategorien: [spielen]
```

`stadt-zuerich-jugendtreff.yml`:

```yaml
id: stadt-zuerich-jugendtreff
name: Jugendtreffs Stadt Zürich
url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_jugendtreff_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326
public_url: https://data.stadt-zuerich.ch/dataset/geo_jugendtreff
defaults:
  kategorien: [treffen]
```

`stadt-zuerich-nachbarschaftshilfe.yml`:

```yaml
id: stadt-zuerich-nachbarschaftshilfe
name: Nachbarschaftshilfe Stadt Zürich
url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_nachbarschaftshilfe_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326
public_url: https://data.stadt-zuerich.ch/dataset/geo_nachbarschaftshilfe
defaults:
  kategorien: [lernen]
```

`TYPENAME` durch Task-1-Werte ersetzen, wenn die Live-Antwort abweicht. `organisation`, `adapter`, gesamtes `mapping`, `geo`, `lizenz`, `bildrechte`, `aktiv` nicht anfassen. Kein `media:`-Block.

- [ ] **Step 4: Loader-Tests grün**

```bash
cd core && uv run pytest -q tests/test_zuerich_opendata_quellen_load.py
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/stadt-zuerich-park.yml \
        instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml \
        instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml \
        core/tests/test_zuerich_opendata_quellen_load.py
git commit -m "$(cat <<'EOF'
feat: bind Park, Jugendtreff and Nachbarschaftshilfe Open Data sources

EOF
)"
```

---

### Task 3: Offline-Fixtures und E2E-Import

**Files:**
- Create: `core/fixtures/opendata/park.geojson`
- Create: `core/fixtures/opendata/jugendtreff.geojson`
- Create: `core/fixtures/opendata/nachbarschaftshilfe.geojson`
- Modify: `core/tests/test_e2e_zuerich_opendata.py`

**Interfaces:**
- Consumes: Produktions-YAMLs aus Task 2; `run(instance, fixtures_dir=..., force=True, now=NOW)`
- Produces: kanonische Treffpunkte unter `data/treffpunkte/{source_id}/` mit Default-Kategorien und Quartiertreff-Feldvertrag

- [ ] **Step 1: Failing E2E-Erwartungen und Fixtures**

`FETCH_URL_REPLACEMENTS` um die drei Produktions-YAMLs erweitern. Der Prefix muss die **ganze** `url:`-Zeile bis einschliesslich Geoportal-Pfad eindeutig treffen (wie bei Quartiertreff), nicht den `public_url`:

```python
FETCH_URL_REPLACEMENTS = {
    "stadt-zuerich-quartiertreff.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Quartiertreff": (
            "url: file:opendata/quartiertreff.geojson"
        ),
    },
    "stadt-zuerich-spielplaetze.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/"
        "POI_oeffentliche_Spielplaetze": "url: file:opendata/spielplaetze.geojson",
        "  url: https://www.ogd.stadt-zuerich.ch/geoportal_data_static/"
        "fotos-der-spielplaetze.zip": "  url: file:opendata/spielplaetze-bilder.zip",
    },
    "stadt-zuerich-park.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park": (
            "url: file:opendata/park.geojson"
        ),
    },
    "stadt-zuerich-jugendtreff.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff": (
            "url: file:opendata/jugendtreff.geojson"
        ),
    },
    "stadt-zuerich-nachbarschaftshilfe.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe": (
            "url: file:opendata/nachbarschaftshilfe.geojson"
        ),
    },
}
```

`test_opendata_fixtures_are_self_contained` um die drei GeoJSONs erweitern.

In `test_offline_zuerich_opendata_sources_import_idempotently` die Source-IDs und Kategorien ergänzen:

```python
    assert {s["id"] for s in report["sources"]} == {
        "stadt-zuerich-quartiertreff",
        "stadt-zuerich-spielplaetze",
        "stadt-zuerich-park",
        "stadt-zuerich-jugendtreff",
        "stadt-zuerich-nachbarschaftshilfe",
    }
    park_docs = load_docs(instance, "stadt-zuerich-park")
    jugend_docs = load_docs(instance, "stadt-zuerich-jugendtreff")
    nachbar_docs = load_docs(instance, "stadt-zuerich-nachbarschaftshilfe")
    assert len(park_docs) == len(load_features("park.geojson"))
    assert len(jugend_docs) == len(load_features("jugendtreff.geojson"))
    assert len(nachbar_docs) == len(load_features("nachbarschaftshilfe.geojson"))
    assert any(external_id.endswith(":pk-private") for external_id in park_docs)
    assert any(external_id.endswith(":jt-private") for external_id in jugend_docs)
    assert any(external_id.endswith(":nh-private") for external_id in nachbar_docs)
    assert {doc["kategorien"][0] for doc in park_docs.values()} == {"spielen"}
    assert {doc["kategorien"][0] for doc in jugend_docs.values()} == {"treffen"}
    assert {doc["kategorien"][0] for doc in nachbar_docs.values()} == {"lernen"}
    assert "media" not in sources["stadt-zuerich-park"]
    assert "media" not in sources["stadt-zuerich-jugendtreff"]
    assert "media" not in sources["stadt-zuerich-nachbarschaftshilfe"]
    assert sources["stadt-zuerich-park"]["geo"]["unresolved"] == 0
```

Neuen Detailtest analog Quartiertreff, Quelle Park (prüft denselben Mapping-Vertrag):

```python
def test_offline_park_record_keeps_every_structured_detail(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-park")
    private = docs["stadt-zuerich-park:pk-private"]
    assert private["titel"] == {"de": "Park am Letten"}
    assert private["adresse"] == "Lettenstrasse 10, 8006 Zürich"
    assert private["source_url"] == "https://data.stadt-zuerich.ch/dataset/geo_park"
    assert private["kategorien"] == ["spielen"]
    assert private["kontakt"]["website"] == "https://www.stadt-zuerich.ch/park-letten"
    assert merkmal(private, "zugaenglichkeit", "Behindertenparkplatz") == ["Vorhanden"]
    leer = docs["stadt-zuerich-park:pk-leer"]
    assert "oeffnungszeiten" not in leer
    assert "merkmale" not in leer
    ohne = docs["stadt-zuerich-park:pk-ohne-adresse"]
    assert ohne["adresse"] == "Sihlpromenade, 8004 Zürich"
```

Fixture `core/fixtures/opendata/park.geojson` (Koordinaten in Zürich-Bounds, `publish_internet: "0"` auf dem vollen Record):

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "id": "poi_park_view.1",
      "geometry": {"type": "Point", "coordinates": [8.5340, 47.3855]},
      "properties": {
        "poi_id": "pk-private",
        "name": "Park am Letten",
        "adresse": "Lettenstrasse 10",
        "strasse": "Lettenstrasse",
        "hausnummer": "10",
        "plz": "8006",
        "ort": "Zürich",
        "publish_internet": "0",
        "www": "https://www.stadt-zuerich.ch/park-letten",
        "mail": "park.letten@example.org",
        "tel": "+41 44 000 00 01",
        "tel2": "+41 44 000 00 02",
        "bemerkung": "Liegewiese am Fluss.",
        "hindernisfreiheit": "1_",
        "behindertenparkplatz": "-1",
        "infrastruktur": "WC_Spielplatz",
        "isbetriebsferien_gebaeude": "1",
        "zvv_label": "Letten",
        "zvv_link": "https://www.zvv.ch/de",
        "oeffnungszeiten_gebaeude_mo": "08:00–20:00",
        "oeffnungszeiten_gebaeude_di": "08:00–20:00",
        "oeffnungszeiten_gebaeude_mi": "08:00–20:00",
        "oeffnungszeiten_gebaeude_do": "08:00–20:00",
        "oeffnungszeiten_gebaeude_fr": "08:00–20:00",
        "oeffnungszeiten_gebaeude_sa": "08:00–20:00",
        "oeffnungszeiten_gebaeude_so": "08:00–20:00",
        "oeffnungszeiten_schalter_mo": "n.a.",
        "oeffnungszeiten_schalter_di": "n.a.",
        "oeffnungszeiten_schalter_mi": "n.a.",
        "oeffnungszeiten_schalter_do": "n.a.",
        "oeffnungszeiten_schalter_fr": "n.a.",
        "oeffnungszeiten_schalter_sa": "n.a.",
        "oeffnungszeiten_schalter_so": "n.a."
      }
    },
    {
      "type": "Feature",
      "id": "poi_park_view.2",
      "geometry": {"type": "Point", "coordinates": [8.5312, 47.3731]},
      "properties": {
        "poi_id": "pk-ohne-adresse",
        "name": "Sihlpromenade",
        "adresse": null,
        "strasse": "Sihlpromenade",
        "plz": "8004",
        "ort": "Zürich",
        "publish_internet": "1",
        "www": null,
        "mail": null,
        "tel": null,
        "tel2": null,
        "bemerkung": null,
        "hindernisfreiheit": "0_",
        "behindertenparkplatz": "0",
        "infrastruktur": ";NULL",
        "isbetriebsferien_gebaeude": "0",
        "zvv_label": null,
        "zvv_link": null,
        "oeffnungszeiten_gebaeude_mo": "n.a.",
        "oeffnungszeiten_gebaeude_di": "n.a.",
        "oeffnungszeiten_gebaeude_mi": "n.a.",
        "oeffnungszeiten_gebaeude_do": "n.a.",
        "oeffnungszeiten_gebaeude_fr": "n.a.",
        "oeffnungszeiten_gebaeude_sa": "n.a.",
        "oeffnungszeiten_gebaeude_so": "n.a.",
        "oeffnungszeiten_schalter_mo": "n.a.",
        "oeffnungszeiten_schalter_di": "n.a.",
        "oeffnungszeiten_schalter_mi": "n.a.",
        "oeffnungszeiten_schalter_do": "n.a.",
        "oeffnungszeiten_schalter_fr": "n.a.",
        "oeffnungszeiten_schalter_sa": "n.a.",
        "oeffnungszeiten_schalter_so": "n.a."
      }
    },
    {
      "type": "Feature",
      "id": "poi_park_view.3",
      "geometry": {"type": "Point", "coordinates": [8.5480, 47.3765]},
      "properties": {
        "poi_id": "pk-leer",
        "name": "Platz ohne Angaben",
        "adresse": "Hirschengraben 1",
        "strasse": "Hirschengraben",
        "plz": "8001",
        "ort": "Zürich",
        "publish_internet": "1",
        "www": null,
        "mail": null,
        "tel": null,
        "tel2": null,
        "bemerkung": "",
        "hindernisfreiheit": "",
        "behindertenparkplatz": null,
        "infrastruktur": "NULL;NULL",
        "isbetriebsferien_gebaeude": "0",
        "zvv_label": null,
        "zvv_link": null,
        "oeffnungszeiten_gebaeude_mo": "n.a.",
        "oeffnungszeiten_gebaeude_di": "n.a.",
        "oeffnungszeiten_gebaeude_mi": "n.a.",
        "oeffnungszeiten_gebaeude_do": "n.a.",
        "oeffnungszeiten_gebaeude_fr": "n.a.",
        "oeffnungszeiten_gebaeude_sa": "n.a.",
        "oeffnungszeiten_gebaeude_so": "n.a.",
        "oeffnungszeiten_schalter_mo": "n.a.",
        "oeffnungszeiten_schalter_di": "n.a.",
        "oeffnungszeiten_schalter_mi": "n.a.",
        "oeffnungszeiten_schalter_do": "n.a.",
        "oeffnungszeiten_schalter_fr": "n.a.",
        "oeffnungszeiten_schalter_sa": "n.a.",
        "oeffnungszeiten_schalter_so": "n.a."
      }
    }
  ]
}
```

`jugendtreff.geojson`: zwei Features, `poi_id` `jt-private` (`publish_internet` `"0"`, Name `Jugendtreff Aussersihl`, Adresse `Helvetiaplatz 1, 8004 Zürich`, Koordinaten `[8.5250, 47.3740]`) und `jt-leer` (leere Kontakt-/Merkmal-Felder wie `pk-leer`, Name `Treff ohne Angaben`, Koordinaten `[8.5400, 47.3800]`).

`nachbarschaftshilfe.geojson`: zwei Features, `poi_id` `nh-private` (`publish_internet` `"0"`, Name `Nachbarschaftshilfe Wiedikon`, Adresse `Birmensdorferstrasse 90, 8003 Zürich`, Koordinaten `[8.5200, 47.3700]`) und `nh-ohne-adresse` (`adresse` null, `strasse` `Idaplatz`, `plz` `8003`, `ort` `Zürich`, Koordinaten `[8.5215, 47.3712]`).

Wochentagsfelder in den zwei kleineren Fixtures wie in `pk-leer` setzen (`n.a.` / null), damit der Import nicht an fehlenden Keys scheitert.

- [ ] **Step 2: E2E rot**

```bash
cd core && uv run pytest -q tests/test_e2e_zuerich_opendata.py
```

Expected: FAIL, fehlende Fixture-Dateien oder Source-Set unvollständig, solange Fixtures/YAMLs noch nicht zusammenpassen.

- [ ] **Step 3: Fixtures schreiben** (Inhalt aus Step 1). Keine ZIP-Dateien.

- [ ] **Step 4: E2E grün**

```bash
cd core && uv run pytest -q tests/test_e2e_zuerich_opendata.py tests/test_zuerich_opendata_quellen_load.py
```

Expected: PASS. Zweiter Lauf im Idempotenz-Test ohne Diff. `pk-private` / `jt-private` / `nh-private` sind importiert trotz `publish_internet: "0"`.

- [ ] **Step 5: Commit**

```bash
git add core/fixtures/opendata/park.geojson \
        core/fixtures/opendata/jugendtreff.geojson \
        core/fixtures/opendata/nachbarschaftshilfe.geojson \
        core/tests/test_e2e_zuerich_opendata.py
git commit -m "$(cat <<'EOF'
test: import Park, Jugendtreff and Nachbarschaftshilfe from fixtures

EOF
)"
```

---

### Task 4: Live-Smoke erweitern

**Files:**
- Modify: `core/tests/live/test_zuerich_opendata_live.py`

**Interfaces:**
- Consumes: dieselben drei Produktions-YAMLs; `CHREISPLUS_LIVE_OPENDATA=1`
- Produces: Untergrenzen `FLOORS` je neuer Quelle; CI bleibt skip

- [ ] **Step 1: Live-Test erweitern (TDD: Assertion auf fünf Quellen)**

```python
PARK = "stadt-zuerich-park"
JUGENDTREFF = "stadt-zuerich-jugendtreff"
NACHBARSCHAFTSHILFE = "stadt-zuerich-nachbarschaftshilfe"
QUELLEN = (
    f"{QUARTIERTREFF}.yml",
    f"{SPIELPLAETZE}.yml",
    f"{PARK}.yml",
    f"{JUGENDTREFF}.yml",
    f"{NACHBARSCHAFTSHILFE}.yml",
)
FLOORS = {
    QUARTIERTREFF: {"records": 20, "kontakt": 20, "merkmale": 20, "adresse": 20},
    SPIELPLAETZE: {"records": 120, "kontakt": 120, "merkmale": 120, "adresse": 120},
    PARK: {"records": 40, "kontakt": 10, "merkmale": 10, "adresse": 20},
    JUGENDTREFF: {"records": 5, "kontakt": 3, "merkmale": 1, "adresse": 5},
    NACHBARSCHAFTSHILFE: {"records": 3, "kontakt": 1, "merkmale": 1, "adresse": 3},
}
```

In `test_live_zuerich_opendata_sources_import_with_playground_images`:

```python
    assert set(sources) == {
        QUARTIERTREFF,
        SPIELPLAETZE,
        PARK,
        JUGENDTREFF,
        NACHBARSCHAFTSHILFE,
    }
    for source_id, kategorie in (
        (QUARTIERTREFF, "treffen"),
        (SPIELPLAETZE, "spielen"),
        (PARK, "spielen"),
        (JUGENDTREFF, "treffen"),
        (NACHBARSCHAFTSHILFE, "lernen"),
    ):
        entries = docs[source_id]
        assert_identity_is_sound(entries, kategorie)
        assert_titles_and_addresses_are_clean(entries)
        assert_details_carry_no_placeholders_or_markup(entries)
        counts = {
            "records": len(entries),
            "kontakt": sum(1 for doc in entries if doc.get("kontakt")),
            "merkmale": sum(1 for doc in entries if doc.get("merkmale")),
            "adresse": sum(1 for doc in entries if doc.get("adresse")),
            "oeffnungszeiten": sum(1 for doc in entries if doc.get("oeffnungszeiten")),
        }
        observed[source_id] = counts
        for field, floor in FLOORS[source_id].items():
            assert counts[field] >= floor, (source_id, field, counts)
    assert "media" not in sources[PARK]
    assert "media" not in sources[JUGENDTREFF]
    assert "media" not in sources[NACHBARSCHAFTSHILFE]
    print(
        "\nlive OpenData Zürich:"
        f"\n  Quartiertreffs: {observed[QUARTIERTREFF]}"
        f"\n  Spielplätze: {observed[SPIELPLAETZE]}"
        f"\n  Parks: {observed[PARK]}"
        f"\n  Jugendtreffs: {observed[JUGENDTREFF]}"
        f"\n  Nachbarschaftshilfe: {observed[NACHBARSCHAFTSHILFE]}"
        f"\n  Spielplätze mit Bild: {len(with_image)}"
        f"\n  media: {media}"
    )
```

Die bestehenden Spielplatz-Bild-Assertions unverändert lassen.

- [ ] **Step 2: Ohne Live-Flag bleibt Skip**

```bash
cd core && uv run pytest -q tests/live/test_zuerich_opendata_live.py
```

Expected: SKIPPED (`set CHREISPLUS_LIVE_OPENDATA=1`).

- [ ] **Step 3: Optionaler Live-Lauf**

```bash
cd core && CHREISPLUS_LIVE_OPENDATA=1 uv run pytest -m live tests/live/test_zuerich_opendata_live.py -s
```

Expected: PASS wenn WFS 200. Floors danach auf ca. zwei Drittel des beobachteten Bestands anheben, aber unter dem beobachteten Wert lassen. Bei HTTP 500: Floors auf den konservativen Startwerten belassen, Failure-Log an die Task-Notiz, Fixture-E2E bleibt die Abnahme.

- [ ] **Step 4: Commit**

```bash
git add core/tests/live/test_zuerich_opendata_live.py
git commit -m "$(cat <<'EOF'
test: smoke Park, Jugendtreff and Nachbarschaftshilfe against live WFS

EOF
)"
```

---

### Task 5: Spec nachziehen und Gates

**Files:**
- Modify: `docs/superpowers/specs/2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md`

**Interfaces:**
- Produces: Status `freigegeben`; `TYPENAME` nicht mehr als Hypothese, falls Task 1 ihn bestätigt hat

- [ ] **Step 1: Spec-Kopf und Abschnitt 4 aktualisieren**

`**Status:** freigegeben`. In Abschnitt 4 die drei GetFeature-URLs mit den tatsächlich verwendeten `TYPENAME`s ausschreiben. Den Satz zur HTTP-500-Hypothese streichen, wenn der WFS bestätigt ist; andernfalls stehen lassen und die verwendeten Hypothesen-URLs als die implementierten URLs kennzeichnen.

- [ ] **Step 2: Python-Gates**

```bash
cd core && uv run pytest -q tests/test_zuerich_opendata_quellen_load.py tests/test_e2e_zuerich_opendata.py tests/live/test_zuerich_opendata_live.py
```

Expected: Loader + E2E PASS, Live SKIPPED ohne Flag.

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md
git commit -m "$(cat <<'EOF'
docs: lock Open Data TYPENAME and mark park sources spec approved

EOF
)"
```

---

## Spec-Abgleich

| Spec | Task |
|---|---|
| Drei YAML-Quellen, GeoJSON, kein neuer Adapter | 2 |
| Kategorien spielen / treffen / lernen | 2 |
| Quartiertreff-Mapping, kein media, kein publish_internet-Filter | 2, 3 |
| `zt_naherholung` ausgeschlossen | Global Constraints |
| Loader-Tests | 2 |
| Fixture-E2E inkl. `publish_internet=0` und Idempotenz | 3 |
| Live-Smoke opt-in | 4 |
| TYPENAME gegen WFS | 1, 5 |
| Branch/Worktree | 1 |
