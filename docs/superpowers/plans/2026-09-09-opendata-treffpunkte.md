# OpenData-Treffpunkte Zürich Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import Zürcher Quartiertreffs und öffentliche Spielplätze über einen gemeinsamen GeoJSON-Adapter, ergänze best-effort ein lokales Spielplatz-Titelbild und zeige die strukturierten Zusatzangaben auf Treffpunkt-Detailseiten.

**Architecture:** Ein generischer GeoJSON-Adapter normalisiert FeatureCollections in quellagnostische Records. Eine kleine deklarative Mapping-Ausdruckssprache baut daraus das allgemeine Treffpunktmodell; eine begrenzte ZIP-Medienkomponente plant Bilder separat und darf den Geoimport nie blockieren. Astro veröffentlicht die kanonischen lokalen Bilder und rendert Kontakt, Öffnungszeiten und allgemeine Merkmale über ein validiertes View Model.

**Tech Stack:** Python 3.12, dataclasses, `jsonschema`, `selectolax`, `zipfile`, pytest, Astro 6, TypeScript, Vitest, Playwright/Axe.

## Global Constraints

- Kein Zürich- oder Datensatzname unter `core/src/chreisplus/`.
- Kein individueller GeoJSON-Adapter für Quartiertreff oder Spielplätze.
- `publish_internet` hat keine Filterwirkung.
- Medienfehler erzeugen eine Warnung, blockieren den GeoJSON-Import nicht und erhalten bestehende Bilddateien und Referenzen für weiterhin vorhandene Entitäten.
- Pro Spielplatz wird höchstens ein Titelbild übernommen.
- ZIP-Medien sind nur innerhalb des Vertrags `record_key + path_regex(?P<key>…) + limit` generisch.
- Zürcher Katalogfelder werden ausschliesslich in den Instanz-YAMLs erwähnt; das Core-Schema kennt nur `kontakt`, `oeffnungszeiten` und `merkmale`.
- CI verwendet nur lokale Fixtures; der Live-Test ist opt-in.
- Öffentliche GeoJSON- und ICS-Exporte bleiben unverändert und enthalten keine neuen Kontakt-, Merkmals- oder Bildfelder.
- Bestehende uncommittete Dateien ausserhalb der in einer Aufgabe genannten Pfade bleiben unberührt.

---

## File Map

### Python Core

- `core/src/chreisplus/register/models.py`: `Source`, `MediaConfig`, `MediaLimits`
- `core/src/chreisplus/register/loader.py`: YAML → Dataclasses, Regex-Vertragsprüfung
- `core/schemas/quelle.json`: Adapter-, `public_url`-, Mapping- und Medienvertrag
- `core/src/chreisplus/adapters/geojson.py`: FeatureCollection → `AdapterBatch`
- `core/src/chreisplus/adapters/registry.py`: Registrierung von `geojson`
- `core/src/chreisplus/transform/mapping.py`: rekursive Mapping-Ausdrücke
- `core/src/chreisplus/transform/normalize.py`: rekursive Null-/Platzhalterbereinigung
- `core/schemas/treffpunkt.json`: allgemeine strukturierte Felder
- `core/src/chreisplus/media/zip_images.py`: sichere Auswahl und Staging von ZIP-Bildern
- `core/src/chreisplus/runner.py`: best-effort Medienlauf, Referenzerhalt, Commit
- `core/src/chreisplus/report.py`: stabiler `media`-Report

### Zürich-Instanz und Fixtures

- `instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml`: Quartiertreff-WFS und Mapping
- `instance-zuerich/quellen/stadt-zuerich-spielplaetze.yml`: Spielplatz-WFS, Mapping und Fotoarchiv
- `core/fixtures/opendata/`: kleine GeoJSON- und ZIP-Testdaten
- `core/tests/test_e2e_zuerich_opendata.py`: kompletter fixture-basierter Quellenlauf
- `core/tests/live/test_zuerich_opendata_live.py`: explizit aktivierter Live-Smoke-Test

### Astro Web

- `core/web/src/integrations/instance-media.ts`: Instanzbilder nach `public/bilder` synchronisieren
- `core/web/src/lib/media-url.ts`: `/bilder/` sicher und base-aware auflösen
- `core/web/src/lib/detail/treffpunkt-model.ts`: strukturierte Treffpunktdaten validieren
- `core/web/src/components/TreffpunktZusatzangaben.astro`: semantische Detailabschnitte
- `core/web/src/styles/detail.css`: Zusatzabschnitte
- `core/web/src/lib/detail/jsonld.ts`: Kontakt in Place-JSON-LD
- `core/web/src/pages/de/treffpunkt/[slug].astro`: Zusatzkomponente einbinden

---

### Task 1: Quellenvertrag für GeoJSON, öffentliche URL und Medien

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`

**Interfaces:**
- Produces: `MediaLimits`, `MediaConfig`, `Source.public_url`, `Source.media`
- Consumes: bestehendes `load_quelle_file(path: Path) -> Source`

- [ ] **Step 1: Write failing loader tests**

Add focused tests that load this complete contract and reject a missing regex group, inverted limits and unknown media keys. The media contract is adapter-independent; do not reject it for REST, Crawl or other primary adapters:

```python
GEOJSON_MEDIA_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
public_url: https://data.example.org/places
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.id
mapping:
  titel: properties.name
media:
  type: zip_images
  url: file:images.zip
  record_key: properties.id
  path_regex: ^images/(?P<key>[^/]+)/.+$
  limit: 1
  bild_herkunft: open_data
  source_url: https://data.example.org/images.zip
  limits:
    max_archive_bytes: 250000000
    max_entries: 5000
    max_file_bytes: 20000000
    max_total_uncompressed_bytes: 500000000
lizenz: cc0
bildrechte: cc0
aktiv: true
"""

def test_loads_geojson_public_url_and_zip_media(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(GEOJSON_MEDIA_YML, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "geojson"
    assert source.public_url == "https://data.example.org/places"
    assert source.media is not None
    assert source.media.record_key == "properties.id"
    assert source.media.limit == 1
    assert source.media.limits.max_entries == 5000

@pytest.mark.parametrize(
    "needle,replacement,message",
    [
        ("(?P<key>[^/]+)", "([^/]+)", "named group 'key'"),
        ("max_entries: 5000", "max_entries: 0", "greater than or equal to 1"),
        ("  source_url:", "  unexpected: true\\n  source_url:", "unexpected"),
    ],
)
def test_rejects_invalid_media_contract(
    tmp_path: Path, needle: str, replacement: str, message: str
):
    path = tmp_path / "places.yml"
    path.write_text(GEOJSON_MEDIA_YML.replace(needle, replacement), encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        load_quelle_file(path)
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
cd core
uv run pytest -q tests/register/test_loader.py
```

Expected: FAIL because `geojson`, `public_url`, `media`, `MediaConfig` and `MediaLimits` do not exist.

- [ ] **Step 3: Add exact dataclasses**

Add:

```python
@dataclass(frozen=True)
class MediaLimits:
    max_archive_bytes: int
    max_entries: int
    max_file_bytes: int
    max_total_uncompressed_bytes: int


@dataclass(frozen=True)
class MediaConfig:
    type: str
    url: str
    record_key: str
    path_regex: str
    limit: int
    bild_herkunft: str
    source_url: str
    limits: MediaLimits
```

Extend `Source` with:

```python
public_url: str | None = None
media: MediaConfig | None = None
```

Keep these defaults after all existing non-default fields so current direct `Source(...)` tests remain source-compatible.

- [ ] **Step 4: Extend JSON Schema and loader**

Add `"geojson"` to the adapter enum, optional `public_url`, recursive mapping expressions via `$defs.mappingExpression`, and `media` with `additionalProperties: false`. Require `media.type == "zip_images"` and all four positive limits.

Implement:

```python
def _load_media(raw: dict) -> MediaConfig | None:
    value = raw.get("media")
    if value is None:
        return None
    pattern = re.compile(value["path_regex"])
    if "key" not in pattern.groupindex:
        raise ValueError("media path_regex must define named group 'key'")
    return MediaConfig(
        type=value["type"],
        url=value["url"],
        record_key=value["record_key"],
        path_regex=value["path_regex"],
        limit=value["limit"],
        bild_herkunft=value["bild_herkunft"],
        source_url=value["source_url"],
        limits=MediaLimits(**value["limits"]),
    )
```

Pass `public_url=raw.get("public_url")` and `media=_load_media(raw)` into `Source`.

- [ ] **Step 5: Run loader tests**

Run:

```bash
cd core
uv run pytest -q tests/register/test_loader.py
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py \
  core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "feat(core): define GeoJSON media source contract"
```

---

### Task 2: Gemeinsamer GeoJSON-Adapter

**Files:**
- Create: `core/src/chreisplus/adapters/geojson.py`
- Create: `core/tests/adapters/test_geojson.py`
- Modify: `core/src/chreisplus/adapters/registry.py`

**Interfaces:**
- Consumes: `read_payload(source, fixtures_dir, http) -> bytes`
- Produces: `geojson.fetch_batch(source: Source, fixtures_dir: Path, http: HttpConfig | None = None) -> AdapterBatch`
- Record shape: `{"properties": <copied source mapping>, "_geojson": {"feature_id", "geometry_type", "lon", "lat"}}`

- [ ] **Step 1: Write failing adapter tests**

Use local fixtures created inside `tmp_path`:

```python
def source(url: str = "file:places.geojson") -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": "City"},
        adapter="geojson",
        url=url,
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.id",
        mapping={"titel": "properties.name"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="cc0",
        aktiv=True,
    )


def test_normalizes_point_feature(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "id": "places.1",
            "properties": {"id": "p1", "name": "Park"},
            "geometry": {"type": "Point", "coordinates": [8.52, 47.37]},
        }],
    }
    (tmp_path / "places.geojson").write_text(json.dumps(payload), encoding="utf-8")
    batch = fetch_batch(source(), tmp_path)
    assert batch.records == [{
        "properties": {"id": "p1", "name": "Park"},
        "_geojson": {
            "feature_id": "places.1",
            "geometry_type": "Point",
            "lon": 8.52,
            "lat": 47.37,
        },
    }]
    assert batch.issues == []


def test_keeps_non_point_as_record_issue(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "id": "places.2",
            "properties": {"id": "p2", "name": "Area"},
            "geometry": {"type": "Polygon", "coordinates": []},
        }],
    }
    (tmp_path / "places.geojson").write_text(json.dumps(payload), encoding="utf-8")
    batch = fetch_batch(source(), tmp_path)
    assert batch.records[0]["_geojson"]["lat"] is None
    assert batch.records[0]["_geojson"]["lon"] is None
    assert batch.issues[0].kind == "geojson_geometry"
```

Also parameterize invalid JSON, top-level array, wrong `type`, missing/non-list `features`, non-object feature and non-object `properties`.

- [ ] **Step 2: Verify tests fail**

```bash
cd core
uv run pytest -q tests/adapters/test_geojson.py
```

Expected: FAIL because module and registry entry do not exist.

- [ ] **Step 3: Implement the adapter**

Implement `fetch_batch` with strict collection checks. For each feature, copy `properties`; never flatten them. Accept only finite two-number Point coordinates and reject booleans. Invalid geometry yields null coordinates plus:

```python
RecordIssue(
    kind="geojson_geometry",
    severity="warn",
    external_id=str(feature.get("id")) if feature.get("id") is not None else None,
    fields=("lat", "lon"),
    message="GeoJSON feature has no usable Point geometry",
)
```

Register `geojson.fetch` in `ADAPTERS` for compatibility and special-case `geojson.fetch_batch` beside `crawl.fetch_batch`.

- [ ] **Step 4: Run adapter and registry tests**

```bash
cd core
uv run pytest -q tests/adapters/test_geojson.py tests/adapters/test_stubs.py
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/geojson.py \
  core/src/chreisplus/adapters/registry.py core/tests/adapters/test_geojson.py
git commit -m "feat(core): add generic GeoJSON adapter"
```

---

### Task 3: Deklaratives Mapping und allgemeines Treffpunktmodell

**Files:**
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/transform/mapping.py`
- Modify: `core/src/chreisplus/transform/normalize.py`
- Modify: `core/src/chreisplus/transform/pipeline.py`
- Modify: `core/schemas/treffpunkt.json`
- Modify: `core/tests/transform/test_mapping.py`
- Modify: `core/tests/transform/test_normalize.py`
- Modify: `core/tests/transform/test_pipeline.py`
- Modify: `core/tests/transform/test_validate.py`

**Interfaces:**
- `MappingExpression = str | {"const": Any} | {"path": str, "transform"?: str} | {"object": dict[str, MappingExpression], "when"?: str | list[str]} | {"list": list[MappingExpression]}`
- Produces: `evaluate_expression(raw, expression) -> Any`
- Canonical structures: `kontakt`, `oeffnungszeiten`, `merkmale`

- [ ] **Step 1: Write failing mapping tests**

Lock recursion, conditions, HTML text and compact lists:

```python
def test_builds_nested_objects_and_compacts_lists():
    raw = {
        "properties": {
            "www": "https://example.org",
            "tel": "+41 44 111 22 33",
            "tel2": "",
            "eignung": "0 - 5 Jahre",
        }
    }
    mapping = {
        "kontakt": {
            "object": {
                "website": "properties.www",
                "telefonnummern": {
                    "list": ["properties.tel", "properties.tel2"],
                },
            },
        },
        "merkmale": {
            "list": [{
                "when": "properties.eignung",
                "object": {
                    "gruppe": {"const": "zielgruppe"},
                    "bezeichnung": {
                        "object": {"de": {"const": "Altersgruppe"}},
                    },
                    "werte": {"list": ["properties.eignung"]},
                },
            }],
        },
    }
    out = map_record(raw, replace(base_source(), mapping=mapping))
    assert out["kontakt"] == {
        "website": "https://example.org",
        "telefonnummern": ["+41 44 111 22 33"],
    }
    assert out["merkmale"][0]["gruppe"] == "zielgruppe"


def test_html_text_replaces_breaks_and_removes_tags():
    expression = {
        "path": "properties.note",
        "transform": "html_text",
    }
    assert evaluate_expression(
        {"properties": {"note": "Erste Zeile<BR>Zweite <b>Zeile</b>"}},
        expression,
    ) == "Erste Zeile\nZweite Zeile"


def test_when_path_list_keeps_expression_if_any_value_is_usable():
    expression = {
        "when": ["properties.montag", "properties.dienstag"],
        "object": {
            "bezeichnung": {"object": {"de": {"const": "Gebäude"}}},
            "wochentage": {
                "object": {
                    "montag": "properties.montag",
                    "dienstag": "properties.dienstag",
                },
            },
        },
    }
    raw = {"properties": {"montag": "n.a.", "dienstag": "09:00–17:00"}}
    assert evaluate_expression(raw, expression)["wochentage"] == {
        "dienstag": "09:00–17:00",
    }
```

- [ ] **Step 2: Write failing schema tests**

Define exact valid shape:

```python
doc["kontakt"] = {
    "website": "https://example.org",
    "email": "ort@example.org",
    "telefonnummern": ["+41 44 111 22 33"],
}
doc["oeffnungszeiten"] = [{
    "bezeichnung": {"de": "Gebäude"},
    "wochentage": {"montag": "09:00–17:00", "sonntag": None},
}]
doc["merkmale"] = [{
    "gruppe": "ausstattung",
    "bezeichnung": {"de": "Spielgeräte"},
    "werte": ["Schaukel, Rutsche"],
}]
assert validate_entity(doc, "treffpunkt", {"spielen"}) == []
```

Add rejection tests for top-level `geraete`, unknown Merkmal group, empty `werte`, unknown weekday and extra nested properties.

- [ ] **Step 3: Verify focused tests fail**

```bash
cd core
uv run pytest -q tests/transform/test_mapping.py \
  tests/transform/test_normalize.py tests/transform/test_validate.py
```

Expected: FAIL on expression dictionaries and unknown schema fields.

- [ ] **Step 4: Implement expression evaluation**

Keep plain strings backward-compatible as dotted paths. Evaluate `when` before the expression body. A string condition requires that path to be usable; a list condition requires at least one usable path after null-marker normalization. Support only transforms:

```python
TRANSFORMS = {
    "html_text": html_text,
}
```

Reject malformed or unknown expression keys with `ValueError`. `list` recursively evaluates entries and drops `None`, empty strings, empty lists and empty objects. `object` recursively evaluates fields and drops empty values.

Use `selectolax.parser.HTMLParser` for text extraction after normalizing `<br>` tags to newlines. Do not execute templates, Python expressions or regex replacements from YAML.

- [ ] **Step 5: Make normalization recursive**

Treat stripped, case-insensitive exact values in this set as null:

```python
NULL_MARKERS = {"", "null", ";null", "null;", "null;null;", "n.a."}
```

Recursively normalize lists and objects, prune null members, and keep the existing `titel`/`beschreibung` string-to-`{"de": ...}` behavior at their canonical top-level keys.

- [ ] **Step 6: Extend Treffpunkt schema**

Add closed optional object/array schemas:

```json
"kontakt": {
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "website": {"type": ["string", "null"]},
    "email": {"type": ["string", "null"]},
    "telefonnummern": {
      "type": "array",
      "items": {"type": "string"},
      "minItems": 1,
      "uniqueItems": true
    }
  }
}
```

Weekday keys are `montag`, `dienstag`, `mittwoch`, `donnerstag`, `freitag`, `samstag`, `sonntag`. `oeffnungszeiten` items require `bezeichnung` and `wochentage`. `merkmale` items require `gruppe`, `bezeichnung`, `werte`; groups are exactly `ausstattung`, `zielgruppe`, `zugaenglichkeit`, `hinweis`.

- [ ] **Step 7: Run transform tests**

```bash
cd core
uv run pytest -q tests/transform/test_mapping.py \
  tests/transform/test_normalize.py tests/transform/test_pipeline.py \
  tests/transform/test_validate.py
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add core/src/chreisplus/register/models.py \
  core/src/chreisplus/transform/mapping.py \
  core/src/chreisplus/transform/normalize.py \
  core/src/chreisplus/transform/pipeline.py core/schemas/treffpunkt.json \
  core/tests/transform
git commit -m "feat(core): map structured Treffpunkt details"
```

---

### Task 4: Begrenzter und sicherer ZIP-Bildplaner

**Files:**
- Create: `core/src/chreisplus/media/__init__.py`
- Create: `core/src/chreisplus/media/zip_images.py`
- Create: `core/tests/media/__init__.py`
- Create: `core/tests/media/test_zip_images.py`

**Interfaces:**
- Produces: `prepare_zip_images(payload, records, source, instance_dir) -> PreparedMedia`
- Produces: `PreparedMedia.bilder_by_key`, `.staging_dir`, `.stats`, `.commit()`, `.cleanup()`
- Consumes: `Source.media`, `get_by_dotted_path`

- [ ] **Step 1: Write ZIP fixtures in tests**

Build archives in memory with `zipfile.ZipFile(BytesIO(), "w")`. Cover:

```python
JPEG = b"\xff\xd8\xff\xe0" + b"test-jpeg"
PNG = b"\x89PNG\r\n\x1a\n" + b"test-png"

def make_zip(entries: dict[str, bytes]) -> bytes:
    out = BytesIO()
    with ZipFile(out, "w") as archive:
        for name, body in entries.items():
            archive.writestr(name, body)
    return out.getvalue()
```

Test the Zürich layout with `sp001/image/sp001_Name_1.JPG.jpg`, natural sorting of `_1`, `_2`, `_10`, stable URL and one selected image.

Test the second contract:

```python
media = replace(
    media_config(),
    record_key="name",
    path_regex=r"^bilder/orte/(?P<key>[^/]+)/originale/.+$",
    limit=3,
)
records = [{"name": "Park A"}]
```

Assert three naturally sorted images are selected from a deeper directory.

- [ ] **Step 2: Add failing security and limits tests**

Cover absolute paths, `../`, backslashes, encrypted entries, directory entries, fake JPEG signatures, unsupported extensions, excess entries, excess individual size, excess uncompressed total and archive payload over `max_archive_bytes`.

Assert one invalid candidate only increments `invalid`, while a structural/path/limit violation raises `MediaArchiveError` and leaves no staging directory behind.

- [ ] **Step 3: Verify tests fail**

```bash
cd core
uv run pytest -q tests/media/test_zip_images.py
```

Expected: FAIL because the media package does not exist.

- [ ] **Step 4: Implement pure planning and staging**

Define:

```python
@dataclass(frozen=True)
class MediaStats:
    matched: int
    selected: int
    missing: int
    orphaned: int
    invalid: int


@dataclass
class PreparedMedia:
    bilder_by_key: dict[str, list[dict[str, object]]]
    staging_dir: Path
    target_dir: Path
    stats: MediaStats



def commit_prepared_media(prepared: PreparedMedia) -> None:
    prepared.target_dir.parent.mkdir(parents=True, exist_ok=True)
    backup = prepared.target_dir.with_name(f".{prepared.target_dir.name}.backup")
    shutil.rmtree(backup, ignore_errors=True)
    if prepared.target_dir.exists():
        os.replace(prepared.target_dir, backup)
    try:
        os.replace(prepared.staging_dir, prepared.target_dir)
    except Exception:
        if backup.exists():
            os.replace(backup, prepared.target_dir)
        raise
    else:
        shutil.rmtree(backup, ignore_errors=True)


def cleanup_prepared_media(prepared: PreparedMedia) -> None:
    shutil.rmtree(prepared.staging_dir, ignore_errors=True)
```

Use `PurePosixPath`; reject names beginning `/`, containing `..`, `\`, NUL or drive-like prefixes. Validate `ZipInfo.file_size` before reading. Match paths with `re.fullmatch`. Generate safe stable filenames as:

```python
digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:20]
filename = f"{digest}{canonical_extension}"
```

Write under a temporary sibling of `instance_dir/data/bilder/{source.id}` so `os.replace` stays on one filesystem. Canonical URL:

```python
f"/bilder/{source.id}/{filename}"
```

The picture object is:

```python
{
    "bild_url": canonical_url,
    "bild_quelle_url": media.source_url,
    "bild_herkunft": media.bild_herkunft,
    "bild_urheber": None,
}
```

- [ ] **Step 5: Run media tests**

```bash
cd core
uv run pytest -q tests/media/test_zip_images.py
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/media core/tests/media
git commit -m "feat(core): stage bounded ZIP image media"
```

---

### Task 5: Best-effort Medienlauf im Runner

**Files:**
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/src/chreisplus/report.py`
- Modify: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `prepare_zip_images(payload: bytes, records: list[dict], source: Source, instance_dir: Path) -> PreparedMedia`
- Produces source report:
  `media: {"status", "matched", "selected", "missing", "orphaned", "invalid"}`
- Status values: `updated`, `preserved`, `none`

- [ ] **Step 1: Write failing successful-media test**

Create a GeoJSON source with two records and a one-image ZIP. Run twice and assert:

```python
entry = source_by_id(report, "places")
assert entry["status"] == "ok"
assert entry["media"] == {
    "status": "updated",
    "matched": 1,
    "selected": 1,
    "missing": 1,
    "orphaned": 0,
    "invalid": 0,
}
doc = json.loads(next((instance / "data/treffpunkte/places").glob("*.json")).read_text())
assert doc["bilder"][0]["bild_url"].startswith("/bilder/places/")
assert len(list((instance / "data/bilder/places").glob("*.jpg"))) == 1
```

Assert dry-run reports the same planned counts but writes neither image nor entity bytes.

- [ ] **Step 2: Write failing media-failure preservation test**

Seed an existing entity and image, then point `media.url` to a missing file while changing the title in GeoJSON. Assert:

```python
assert entry["status"] == "ok"
assert entry["changed"] == 1
assert entry["media"]["status"] == "preserved"
assert any(a["kind"] == "media_failed" for a in entry["alerts"])
updated = json.loads(existing_entity.read_text())
assert updated["titel"]["de"] == "Updated title"
assert updated["bilder"] == old_bilder
assert existing_image.read_bytes() == old_image_bytes
```

Add a new GeoJSON record and assert it imports without `bilder`. Remove an old record and assert its preserved image is removed or omitted when rebuilding the preserved directory for current IDs.

- [ ] **Step 3: Verify tests fail**

```bash
cd core
uv run pytest -q tests/test_runner.py -k "media"
```

Expected: FAIL because runner and report have no media integration.

- [ ] **Step 4: Integrate media without blocking primary data**

After `fetch_batch` succeeds:

1. Attempt `get_payload(source.media.url, fixtures_dir, http)`.
2. Call `prepare_zip_images`.
3. Inject `bilder_by_key[record_key]` into `raw["_media"]["bilder"]`.
4. On any media exception, add `media_failed` warning and load existing `bilder` by prefixed external ID.
5. After each successful `transform_record`, restore old `bilder` only in preserved mode.
6. Run the existing aggregate geo guard.
7. Commit staged media only after that guard and before entity upserts.
8. In preserved mode, rebuild the source image directory from existing image references belonging to currently observed IDs; do not preserve removed IDs.
9. Always clean staging in `finally`.

Change canonical source links in both `transform_record` and `_organisation_doc` to:

```python
source.public_url or source.url
```

Do not change `source.url` for fetching.

- [ ] **Step 5: Extend reports**

Add optional `media: dict[str, object] | None = None` to `source_report`; include it only when configured. Keep aggregate report behavior unchanged.

- [ ] **Step 6: Run runner and CLI tests**

```bash
cd core
uv run pytest -q tests/test_runner.py tests/test_cli.py
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add core/src/chreisplus/runner.py core/src/chreisplus/report.py \
  core/tests/test_runner.py core/tests/test_cli.py
git commit -m "feat(core): enrich source images without blocking imports"
```

---

### Task 6: Zürcher Quellen, lokale E2E-Fixtures und Live-Smoke-Test

**Files:**
- Create: `instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml`
- Create: `instance-zuerich/quellen/stadt-zuerich-spielplaetze.yml`
- Create: `core/fixtures/opendata/quartiertreff.geojson`
- Create: `core/fixtures/opendata/spielplaetze.geojson`
- Create: `core/fixtures/opendata/spielplaetze-bilder.zip`
- Create: `core/tests/test_zuerich_opendata_quellen_load.py`
- Create: `core/tests/test_e2e_zuerich_opendata.py`
- Create: `core/tests/live/test_zuerich_opendata_live.py`
- Modify: `core/pyproject.toml`

**Interfaces:**
- Consumes all contracts from Tasks 1–5
- Produces two active Zürich sources and fixture-only E2E proof

- [ ] **Step 1: Add minimal source fixtures**

Quartiertreff fixture must contain one `publish_internet: "0"` record with all contact, opening-hours and accessibility fields. Spielplatz fixture must contain:

- one `publish_internet: "0"` record with image,
- one record without address,
- one record without image,
- one orphan archive folder.

Keep binary fixtures under 20 KB total.

- [ ] **Step 2: Write failing source-load and E2E tests**

The source-load test validates both production YAMLs without network access.

The E2E test copies YAML text while replacing the three network URLs with fixture URLs, runs a temporary instance twice and asserts:

```python
assert {s["id"] for s in report["sources"]} == {
    "stadt-zuerich-quartiertreff",
    "stadt-zuerich-spielplaetze",
}
assert all(s["status"] == "ok" for s in report["sources"])
assert len(quartiertreff_docs) == len(quartiertreff_fixture["features"])
assert len(spielplatz_docs) == len(spielplatz_fixture["features"])
assert any(
    d["external_id"].endswith(":qt-private")
    for d in quartiertreff_docs
)
assert {d["kategorien"][0] for d in quartiertreff_docs} == {"treffen"}
assert {d["kategorien"][0] for d in spielplatz_docs} == {"spielen"}
assert tree_bytes(instance / "data") == bytes_after_first_run
```

- [ ] **Step 3: Write exact production YAMLs**

Use these fetch URLs:

```text
https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Quartiertreff?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_quartiertreffhaus_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326
https://www.ogd.stadt-zuerich.ch/wfs/geoportal/POI_oeffentliche_Spielplaetze?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=poi_spielplatz_view&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326
```

Use these public/resource URLs:

```text
https://data.stadt-zuerich.ch/dataset/geo_quartiertreff
https://data.stadt-zuerich.ch/dataset/geo_poi_oeffentliche_spielplaetze
https://www.ogd.stadt-zuerich.ch/geoportal_data_static/fotos-der-spielplaetze.zip
```

Set both frequencies to `monatlich`, licenses to `cc0`, bounds to:

```yaml
min_lat: 47.30
max_lat: 47.45
min_lon: 8.44
max_lon: 8.63
```

Map all seven weekday source fields for both Gebäude and Schalter. Build `kontakt`, `oeffnungszeiten` and every Zürich-specific catalogue value through Task 3 expressions. Never mention `publish_internet` in conditions.

- [ ] **Step 4: Run fixture E2E**

```bash
cd core
uv run pytest -q tests/test_zuerich_opendata_quellen_load.py \
  tests/test_e2e_zuerich_opendata.py
```

Expected: PASS.

- [ ] **Step 5: Add opt-in live test**

Register:

```toml
markers = [
  "live: uses external OpenData services and is skipped unless explicitly enabled",
]
```

At module level:

```python
pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(
        os.environ.get("CHREISPLUS_LIVE_OPENDATA") != "1",
        reason="set CHREISPLUS_LIVE_OPENDATA=1",
    ),
]
```

Copy only the two production YAMLs plus categories and quartier geometry to a temporary instance. Assert non-empty unique IDs, finite in-bounds coordinates, categories and at least one local playground image. Print observed entity and matched-image counts; do not assert 29, 188 or 128 exactly.

- [ ] **Step 6: Run normal tests and opt-in smoke**

```bash
cd core
uv run pytest -q tests/test_zuerich_opendata_quellen_load.py \
  tests/test_e2e_zuerich_opendata.py tests/live/test_zuerich_opendata_live.py
CHREISPLUS_LIVE_OPENDATA=1 \
  uv run pytest -m live tests/live/test_zuerich_opendata_live.py -s
```

Expected: regular run skips live test and passes; enabled run passes against current Zürich data.

- [ ] **Step 7: Commit**

```bash
git add instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml \
  instance-zuerich/quellen/stadt-zuerich-spielplaetze.yml \
  core/fixtures/opendata core/tests/test_zuerich_opendata_quellen_load.py \
  core/tests/test_e2e_zuerich_opendata.py core/tests/live \
  core/pyproject.toml
git commit -m "feat(zuerich): connect OpenData Treffpunkte"
```

---

### Task 7: Lokale Instanzbilder im Astro-Build veröffentlichen

**Files:**
- Create: `core/web/src/integrations/instance-media.ts`
- Create: `core/web/src/lib/media-url.ts`
- Create: `core/web/test/instance-media.test.ts`
- Modify: `core/web/astro.config.ts`
- Modify: `core/web/src/lib/liste/card.ts`
- Modify: `core/web/test/theme-image.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Produces: `syncInstanceMedia(instanceDir: string, publicDir: string) -> void`
- Produces: `entityMediaUrl(src: unknown, base: string) -> string | null`
- Canonical accepted prefix: `/bilder/`

- [ ] **Step 1: Write failing media publication tests**

Test copying and stale cleanup:

```ts
it("replaces generated public images from the selected instance", () => {
  writeFileSync(join(publicDir, "bilder/stale.jpg"), "stale");
  writeFileSync(join(instanceDir, "data/bilder/source/a.jpg"), "current");
  syncInstanceMedia(instanceDir, publicDir);
  expect(existsSync(join(publicDir, "bilder/stale.jpg"))).toBe(false);
  expect(readFileSync(join(publicDir, "bilder/source/a.jpg"), "utf8"))
    .toBe("current");
});
```

Test URL rules:

```ts
expect(entityMediaUrl("/bilder/source/a.jpg", "/")).toBe(
  "/bilder/source/a.jpg",
);
expect(entityMediaUrl("/bilder/source/a.jpg", "/portal/")).toBe(
  "/portal/bilder/source/a.jpg",
);
expect(entityMediaUrl("../bilder/a.jpg", "/")).toBeNull();
expect(entityMediaUrl("/theme-assets/a.png", "/")).toBeNull();
expect(entityMediaUrl("javascript:alert(1)", "/")).toBeNull();
```

- [ ] **Step 2: Verify tests fail**

```bash
cd core/web
npm test -- test/instance-media.test.ts test/theme-image.test.ts
```

Expected: FAIL because both modules are missing and current card handling does not rebase `/bilder/`.

- [ ] **Step 3: Implement synchronization and URL resolution**

`syncInstanceMedia` removes only `{publicDir}/bilder`, then recursively copies `{instanceDir}/data/bilder` if present. Call it in `astro.config.ts` before `loadEntities`.

`entityMediaUrl` accepts only root-relative paths beginning `/bilder/`, rejects `..`, backslashes, query/fragment traversal and encoded traversal, then prefixes normalized `base`.

In `cardModel`, route entity `bilder[].bild_url` through `entityMediaUrl`; keep theme fallbacks through `themeAssetUrl`.

Add:

```gitignore
/core/web/public/bilder/
```

- [ ] **Step 4: Run web media tests and builds**

```bash
cd core/web
npm test -- test/instance-media.test.ts test/theme-image.test.ts
CHREISPLUS_INSTANCE=test/fixtures/mini-instance npm run build
CHREISPLUS_INSTANCE=test/fixtures/mini-instance \
  CHREISPLUS_BASE=/portal/ npm run build
```

Expected: tests and both builds PASS; copied images exist below the built base path.

- [ ] **Step 5: Commit**

```bash
git add .gitignore core/web/astro.config.ts \
  core/web/src/integrations/instance-media.ts core/web/src/lib/media-url.ts \
  core/web/src/lib/liste/card.ts core/web/test/instance-media.test.ts \
  core/web/test/theme-image.test.ts
git commit -m "feat(web): publish canonical instance images"
```

---

### Task 8: Treffpunkt-Zusatzangaben und JSON-LD

**Files:**
- Create: `core/web/src/lib/detail/treffpunkt-model.ts`
- Create: `core/web/src/components/TreffpunktZusatzangaben.astro`
- Create: `core/web/src/styles/detail.css`
- Modify: `core/web/src/lib/types.ts`
- Modify: `core/web/src/lib/detail/jsonld.ts`
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/test/fixtures/mini-instance/data/treffpunkte/src-a/tp_park.json`
- Modify: `core/web/test/detail.test.ts`
- Modify: `core/web/test/export.test.ts`
- Modify: `core/web/test/a11y/axe.spec.ts`

**Interfaces:**
- Produces: `treffpunktDetails(entity: JoinedEntity) -> TreffpunktDetailModel`
- Consumes canonical `kontakt`, `oeffnungszeiten`, `merkmale`
- JSON-LD keeps canonical detail URL in `url`; official website is emitted as `sameAs`

- [ ] **Step 1: Add TypeScript structures and failing model tests**

Define:

```ts
export type Kontakt = {
  website?: string | null;
  email?: string | null;
  telefonnummern?: string[];
};

export type Oeffnungszeit = {
  bezeichnung: Record<string, string>;
  wochentage: Partial<Record<Wochentag, string | null>>;
};

export type Merkmal = {
  gruppe: "ausstattung" | "zielgruppe" | "zugaenglichkeit" | "hinweis";
  bezeichnung: Record<string, string>;
  werte: string[];
};
```

Add tests to `detail.test.ts` proving:

- unsafe website schemes are omitted,
- valid website, mail and telephone links are produced,
- empty weekdays and empty feature values disappear,
- feature groups preserve configured labels and source order,
- all-empty structures produce no section model.

- [ ] **Step 2: Verify detail tests fail**

```bash
cd core/web
npm test -- test/detail.test.ts
```

Expected: FAIL because `treffpunktDetails` does not exist.

- [ ] **Step 3: Implement the pure view model**

Return:

```ts
type TreffpunktDetailModel = {
  kontakt: {
    website: { href: string; label: string } | null;
    email: { href: string; label: string } | null;
    telefone: { href: string; label: string }[];
  } | null;
  oeffnungszeiten: {
    label: string;
    tage: { label: string; value: string }[];
  }[];
  merkmale: Record<
    Merkmal["gruppe"],
    { label: string; values: string[] }[]
  >;
};
```

Allow only `http:` and `https:` for website, construct `mailto:` from a plain validated address, and construct `tel:` by retaining a leading `+` and digits. Never place raw source strings directly into `href`.

- [ ] **Step 4: Build the semantic component**

Render only non-empty sections with `<section>` and `<h2>`. Use `<dl>` for opening hours and labelled features and `<ul>` for multiple phones. Put the component inside the existing `data-pagefind-body` region so target groups and facilities are searchable. Keep the hero and related lists unchanged.

- [ ] **Step 5: Extend JSON-LD safely**

For Treffpunkte:

```ts
const details = treffpunktDetails(entity);
if (details?.kontakt?.website !== null) {
  ld.sameAs = details.kontakt.website.href;
}
if (details?.kontakt?.email !== null) {
  ld.email = details.kontakt.email.label;
}
if (details?.kontakt?.telefone[0] !== undefined) {
  ld.telephone = details.kontakt.telefone[0].label;
}
```

Keep `@id` and `url` canonical. Never emit raw `merkmale` or opening-hour codes.

- [ ] **Step 6: Add regression and accessibility assertions**

Populate the mini Treffpunkt fixture with every section. Assert rendered headings, links, labels and image URL. Assert `buildTreffpunkteGeojson` output has none of `kontakt`, `oeffnungszeiten`, `merkmale` or `bilder`; assert ICS remains unchanged.

Run Axe against the populated Treffpunkt detail route and add keyboard-focus assertions for website, email and telephone links.

- [ ] **Step 7: Run focused web gates**

```bash
cd core/web
npm test -- test/detail.test.ts test/export.test.ts \
  test/instance-media.test.ts test/theme-image.test.ts
npm run typecheck
npm run lint
npm run build
```

Expected: all PASS.

- [ ] **Step 8: Run accessibility gate**

In terminal 1:

```bash
cd core/web
HOST=127.0.0.1 PORT=4321 \
  CHREISPLUS_INSTANCE=test/fixtures/mini-instance npm run preview:node
```

In terminal 2:

```bash
cd core/web
A11Y_BASE_URL=http://127.0.0.1:4321 npm run test:a11y
```

Expected: PASS with no serious or critical Axe violations.

- [ ] **Step 9: Commit**

```bash
git add core/web/src/lib/types.ts \
  core/web/src/lib/detail/treffpunkt-model.ts \
  core/web/src/lib/detail/jsonld.ts \
  core/web/src/components/TreffpunktZusatzangaben.astro \
  core/web/src/styles/detail.css \
  'core/web/src/pages/de/treffpunkt/[slug].astro' \
  core/web/test/fixtures/mini-instance/data/treffpunkte/src-a/tp_park.json \
  core/web/test/detail.test.ts core/web/test/export.test.ts \
  core/web/test/a11y/axe.spec.ts
git commit -m "feat(web): show structured Treffpunkt details"
```

---

### Task 9: Gesamtverifikation und Dokumentationsabgleich

**Files:**
- Modify only if behavior differs: `docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md`
- Modify: `.superpowers/sdd/progress.md`

**Interfaces:**
- Consumes all previous tasks
- Produces final verification evidence; no functional code

- [ ] **Step 1: Run all Python gates**

```bash
cd core
uv run ruff check
uv run ruff format --check
uv run pytest -v
uv run chreisplus run --instance beispiel-stadt --force
```

Expected: all commands exit 0; live tests are skipped unless explicitly enabled.

- [ ] **Step 2: Run all web gates**

```bash
cd core/web
npm test
npm run typecheck
npm run lint
npm run build
npm run test:apca
```

Expected: all commands exit 0.

- [ ] **Step 3: Run final live smoke once**

```bash
cd core
CHREISPLUS_LIVE_OPENDATA=1 \
  uv run pytest -m live tests/live/test_zuerich_opendata_live.py -s
```

Expected: both sources import non-empty current data; output prints observed counts and at least one playground image is materialized.

- [ ] **Step 4: Inspect generated boundaries**

Verify:

```bash
rg -n "geraete|elemente|besonderes|hindernisfreiheit|behindertenparkplatz" \
  core/src core/schemas/treffpunkt.json
rg -n "kontakt|oeffnungszeiten|merkmale|bilder" core/web/dist/export
```

Expected: first command finds no Zürich source fields in Core implementation/schema; second finds no new structured or image fields in public exports.

- [ ] **Step 5: Update progress and commit only real documentation changes**

Record completed package, test evidence and observed live counts in `.superpowers/sdd/progress.md`. If implementation required an approved behavior change, update the design spec in the same commit; otherwise leave it untouched.

```bash
git add .superpowers/sdd/progress.md \
  docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md
git diff --cached --quiet || \
  git commit -m "docs: record OpenData Treffpunkte completion"
```

