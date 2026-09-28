# Nachbarschaftshilfe Label and Logo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spell out the whole word `NBH` as `Nachbarschaftshilfe` on titles from `stadt-zuerich-nachbarschaftshilfe`, and attach one shared PNG logo to every Treffpunkt from that source.

**Architecture:** A generic `replace` mapping expression rewrites strings and leaves every other value alone. A `static_image` media type resolves one PNG next to the source YAML at load time, copies it once into `data/bilder/<source-id>/`, and stamps the same `bilder` entry onto every record. The existing runner already refuses to publish that plan when a delivery contains no records, so an empty batch neither writes nor deletes the logo.

**Tech Stack:** Python 3.12, uv, pytest, JSON Schema, PyYAML. Tests from the repo root: `uv run --project core pytest …`. Lint: `uv run --project core ruff check …`.

## Global Constraints

- Only `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml` changes among sources. Park, Jugendtreff, Spielplatz, Quartiertreff, and every other source stay without this logo.
- `titel` is the only field that rewrites `NBH`. `properties.namenzus` stays unmapped.
- Replacement token is the exact sequence `NBH`, case-sensitive, not touching a Unicode letter or digit on either side. Every non-overlapping match is replaced.
- `NBH Kreis 6` becomes `Nachbarschaftshilfe Kreis 6`. `Förderverein NBH Zürich` becomes `Förderverein Nachbarschaftshilfe Zürich`. `Verein Nachbarschaftshilfe Kreis 5` stays unchanged. `NBH NBH` becomes `Nachbarschaftshilfe Nachbarschaftshilfe`.
- Only strings are rewritten. `null` and other types pass through unchanged. A missing name stays missing.
- An already stored Treffpunkt keeps `id` and `slug` on the next import. That freeze already lives in `core/src/chreisplus/store/canonical.py` (`to_write["slug"] = existing["slug"]`). Do not add a new slug mechanism.
- Logo file: `instance-zuerich/quellen/assets/nachbarschaft-zuerich.png`.
- Media block: `type: static_image`, `file: assets/nachbarschaft-zuerich.png`, `bild_herkunft: erlaubnis`.
- `file` is relative to the YAML file's directory. Absolute paths and `..` are invalid and fail while loading the source. The file must exist, be a regular file, and start with the PNG magic bytes `\x89PNG\r\n\x1a\n`. A missing file, a directory, or a non-PNG fails loading before fetch and upsert.
- Published file: `data/bilder/stadt-zuerich-nachbarschaftshilfe/nachbarschaft-zuerich.png`, copied once.
- Injected image object, before normalize drops nulls:

```json
{
  "bild_url": "/bilder/stadt-zuerich-nachbarschaftshilfe/nachbarschaft-zuerich.png",
  "bild_quelle_url": null,
  "bild_herkunft": "erlaubnis",
  "bild_urheber": null
}
```

- Media report for a non-empty delivery: `status: updated`, `matched` and `selected` equal the record count, `missing`, `orphaned`, and `invalid` are 0.
- A delivery with no records does not publish the file and does not delete an already published logo. The runner already does this when a prepared plan is `updated` and nothing was observed: it sets status `preserved`, reports zero counters, and skips the commit.
- A second run with the same data does not change `data/`.
- `lizenz` stays `cc0`. `bildrechte` becomes `urheberrecht-vorbehalten`. Default category stays `lernen`.
- No UI change.

## File structure

- `core/schemas/quelle.json` — allow the `replace` expression and the `static_image` media object.
- `core/src/chreisplus/transform/mapping.py` — evaluate `replace`.
- `core/src/chreisplus/register/models.py` — `StaticImageMediaConfig`.
- `core/src/chreisplus/register/loader.py` — resolve and check the PNG while loading the YAML.
- `core/src/chreisplus/media/static_images.py` — copy the PNG once and stamp every record. New file, one responsibility.
- `core/src/chreisplus/runner.py` — dispatch `static_image` beside HTTP and ZIP. Do not send it through the ZIP downloader.
- `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml` — title expression, `bilder`, media, `bildrechte`.
- `instance-zuerich/quellen/assets/nachbarschaft-zuerich.png` — the supplied logo.
- Tests listed on each task.

---

### Task 1: Bounded string replacement in the mapping grammar

**Files:**
- Modify: `core/schemas/quelle.json` (`$defs.mappingExpression`)
- Modify: `core/src/chreisplus/transform/mapping.py`
- Test: `core/tests/transform/test_mapping_expressions.py`

**Interfaces:**
- Consumes: `evaluate_expression(raw, expression)` in `core/src/chreisplus/transform/mapping.py`.
- Produces: expression keys exactly `{replace, from, to}`. `replace` is any mapping expression. `from` is a non-empty string. `to` is a string. A string result is rewritten. `None` and non-strings are returned unchanged.

- [ ] **Step 1: Write the failing tests**

Add this block at the end of `core/tests/transform/test_mapping_expressions.py`:

```python
# --- replace ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("NBH Kreis 6", "Nachbarschaftshilfe Kreis 6"),
        ("Förderverein NBH Zürich", "Förderverein Nachbarschaftshilfe Zürich"),
        ("Verein Nachbarschaftshilfe Kreis 5", "Verein Nachbarschaftshilfe Kreis 5"),
        ("NBH NBH", "Nachbarschaftshilfe Nachbarschaftshilfe"),
        ("Platz ohne Kürzel", "Platz ohne Kürzel"),
        ("nbh Kreis 6", "nbh Kreis 6"),
        ("NBH2", "NBH2"),
        ("2NBH", "2NBH"),
        ("XNBH", "XNBH"),
        ("NBHä", "NBHä"),
        ("NBH-Kreis", "Nachbarschaftshilfe-Kreis"),
    ],
)
def test_replace_rewrites_each_bounded_token(value, expected):
    raw = {"properties": {"name": value}}
    expression = {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }

    assert evaluate_expression(raw, expression) == expected


def test_replace_passes_null_and_non_strings_through():
    expression = {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }

    assert evaluate_expression({"properties": {"name": None}}, expression) is None
    assert evaluate_expression({"properties": {}}, expression) is None
    assert evaluate_expression({"properties": {"name": 6}}, expression) == 6


def test_replace_rejects_an_empty_needle_before_reading_the_value():
    with pytest.raises(ValueError, match="replace from must be a non-empty string"):
        evaluate_expression(
            {"properties": {}},
            {"replace": "properties.name", "from": "", "to": "Nachbarschaftshilfe"},
        )


@pytest.mark.parametrize(
    "expression",
    [
        {"replace": "properties.name", "from": "NBH"},
        {"replace": "properties.name", "to": "Nachbarschaftshilfe"},
        {"replace": "properties.name", "from": 3, "to": "Nachbarschaftshilfe"},
        {"replace": "properties.name", "from": "NBH", "to": None},
        {
            "replace": "properties.name",
            "from": "NBH",
            "to": "Nachbarschaftshilfe",
            "path": "properties.name",
        },
    ],
)
def test_replace_rejects_a_broken_expression(expression):
    with pytest.raises(ValueError, match="replace|invalid mapping expression keys"):
        evaluate_expression({"properties": {"name": "NBH"}}, expression)
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `uv run --project core pytest core/tests/transform/test_mapping_expressions.py::test_replace_rewrites_each_bounded_token core/tests/transform/test_mapping_expressions.py::test_replace_passes_null_and_non_strings_through core/tests/transform/test_mapping_expressions.py::test_replace_rejects_an_empty_needle_before_reading_the_value core/tests/transform/test_mapping_expressions.py::test_replace_rejects_a_broken_expression -v`

Expected: FAIL with `invalid mapping expression keys`.

- [ ] **Step 3: Accept the expression in the schema and evaluate it**

In `core/schemas/quelle.json`, add this object as another branch of `$defs.mappingExpression.oneOf`, after the `lookup` branch:

```json
{
  "type": "object",
  "description": "Rewrites each bounded occurrence of `from` inside a string. Null and non-strings pass through. `from` is case-sensitive and must not touch a Unicode letter or digit.",
  "required": ["replace", "from", "to"],
  "properties": {
    "replace": {"$ref": "#/$defs/mappingExpression"},
    "from": {"type": "string", "minLength": 1},
    "to": {"type": "string"}
  },
  "additionalProperties": false
}
```

In `core/src/chreisplus/transform/mapping.py`, add this helper next to `strip_empty_parens`:

```python
def _replace_bounded(text: str, needle: str, replacement: str) -> str:
    parts: list[str] = []
    index = 0
    while True:
        found = text.find(needle, index)
        if found < 0:
            parts.append(text[index:])
            return "".join(parts)
        end = found + len(needle)
        before_ok = found == 0 or not text[found - 1].isalnum()
        after_ok = end == len(text) or not text[end].isalnum()
        if before_ok and after_ok:
            parts.append(text[index:found])
            parts.append(replacement)
            index = end
        else:
            parts.append(text[index : found + 1])
            index = found + 1
```

In `evaluate_expression`, before `raise _invalid_keys(expression)`, add:

```python
    if keys == {"replace", "from", "to"}:
        needle = expression["from"]
        replacement = expression["to"]
        if not isinstance(needle, str) or needle == "":
            raise ValueError("mapping replace from must be a non-empty string")
        if not isinstance(replacement, str):
            raise ValueError("mapping replace to must be a string")
        value = evaluate_expression(raw, expression["replace"])
        if not isinstance(value, str):
            return value
        return _replace_bounded(value, needle, replacement)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_mapping_expressions.py -v`

Expected: PASS.

- [ ] **Step 5: Lint and commit**

Run: `uv run --project core ruff check core/src/chreisplus/transform/mapping.py core/tests/transform/test_mapping_expressions.py`

Expected: no findings.

```bash
git add core/schemas/quelle.json core/src/chreisplus/transform/mapping.py core/tests/transform/test_mapping_expressions.py
git commit -m "$(cat <<'EOF'
Spell out a bounded token inside mapped strings.

EOF
)"
```

---

### Task 2: Publish one local PNG onto every record

**Files:**
- Create: `core/src/chreisplus/media/static_images.py`
- Modify: `core/schemas/quelle.json` (`media.oneOf`)
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/src/chreisplus/runner.py`
- Test: `core/tests/register/test_loader.py`
- Test: `core/tests/media/test_static_images.py`
- Test: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `PreparedMedia` and `MediaStats` from `core/src/chreisplus/media/zip_images.py`. `commit_prepared_media` already swaps `staging_dir` onto `target_dir`.
- Produces:
  - `StaticImageMediaConfig(type: str, file: str, bild_herkunft: str)` in `core/src/chreisplus/register/models.py`. `file` is the resolved absolute path of the PNG.
  - `Source.media` union becomes `MediaConfig | HttpImagesMediaConfig | StaticImageMediaConfig | None`.
  - `prepare_static_images(records: list[dict], source: Source, instance_dir: Path) -> PreparedMedia`. It writes `<stem>.png` once under the staging directory, where the stem is the file name of `source.media.file`. It sets `record["_media"] = {"bilder": [item]}` on every record. `item` is:

```python
{
    "bild_url": f"/bilder/{source.id}/{filename}",
    "bild_quelle_url": None,
    "bild_herkunft": media.bild_herkunft,
    "bild_urheber": None,
}
```

  - Stats: `matched == selected == len(records)`, and `missing == orphaned == invalid == 0`.
  - `_load_media(raw, quelle_path)` resolves `file` against `quelle_path.parent`.

- [ ] **Step 1: Write the failing loader tests**

Add to `core/tests/register/test_loader.py`:

```python
STATIC_IMAGE_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.id
mapping:
  titel: properties.name
media:
  type: static_image
  file: assets/logo.png
  bild_herkunft: erlaubnis
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _write_static_source(tmp_path: Path, yml: str, body: bytes | None) -> Path:
    path = tmp_path / "places.yml"
    path.write_text(yml, encoding="utf-8")
    if body is not None:
        asset = tmp_path / "assets"
        asset.mkdir()
        (asset / "logo.png").write_bytes(body)
    return path


def test_loads_a_static_image_next_to_the_source(tmp_path: Path):
    from chreisplus.register.models import StaticImageMediaConfig

    path = _write_static_source(tmp_path, STATIC_IMAGE_YML, PNG_MAGIC + b"logo")
    source = load_quelle_file(path)

    assert isinstance(source.media, StaticImageMediaConfig)
    assert source.media.type == "static_image"
    assert source.media.file == str((tmp_path / "assets" / "logo.png").resolve())
    assert source.media.bild_herkunft == "erlaubnis"


@pytest.mark.parametrize(
    ("yml_file", "body", "message"),
    [
        ("../logo.png", PNG_MAGIC, r"\.\."),
        ("/tmp/logo.png", PNG_MAGIC, "relative"),
        ("assets/logo.png", None, "not found"),
        ("assets/logo.png", b"not-a-png", "PNG"),
    ],
)
def test_static_image_rejects_an_unsafe_or_unreadable_file(
    tmp_path: Path, yml_file: str, body: bytes | None, message: str
):
    yml = STATIC_IMAGE_YML.replace("assets/logo.png", yml_file)
    path = _write_static_source(tmp_path, yml, body if yml_file == "assets/logo.png" else None)
    if yml_file == "../logo.png":
        (tmp_path.parent / "logo.png").write_bytes(PNG_MAGIC)
    with pytest.raises(ValueError, match=message):
        load_quelle_file(path)


def test_static_image_rejects_a_directory(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(STATIC_IMAGE_YML, encoding="utf-8")
    (tmp_path / "assets" / "logo.png").mkdir(parents=True)
    with pytest.raises(ValueError, match="not found or not a PNG"):
        load_quelle_file(path)
```

The loader messages these tests match are fixed in Step 4: `static_image file must not contain '..'`, `static_image file must be a relative path`, and `static_image file not found or not a PNG: …`.

- [ ] **Step 2: Write the failing media and runner tests**

Create `core/tests/media/test_static_images.py`:

```python
from pathlib import Path

from chreisplus.media.static_images import prepare_static_images
from chreisplus.register.models import Source, StaticImageMediaConfig

PNG = b"\x89PNG\r\n\x1a\n" + b"logo"


def _source(path: Path) -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": "City"},
        adapter="geojson",
        url="file:places.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={"titel": "properties.name", "bilder": {"path": "_media.bilder"}},
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="urheberrecht-vorbehalten",
        aktiv=True,
        media=StaticImageMediaConfig(
            type="static_image",
            file=str(path),
            bild_herkunft="erlaubnis",
        ),
    )


def test_prepare_static_image_copies_one_file_onto_every_record(tmp_path: Path):
    logo = tmp_path / "logo.png"
    logo.write_bytes(PNG)
    records = [
        {"properties": {"poi_id": "a"}},
        {"properties": {"poi_id": "b"}},
    ]

    prepared = prepare_static_images(records, _source(logo), tmp_path / "instance")

    assert prepared.stats.matched == 2
    assert prepared.stats.selected == 2
    assert prepared.stats.missing == 0
    assert prepared.stats.orphaned == 0
    assert prepared.stats.invalid == 0
    staged = list(prepared.staging_dir.iterdir())
    assert [path.name for path in staged] == ["logo.png"]
    assert staged[0].read_bytes() == PNG
    item = {
        "bild_url": "/bilder/places/logo.png",
        "bild_quelle_url": None,
        "bild_herkunft": "erlaubnis",
        "bild_urheber": None,
    }
    assert records[0]["_media"]["bilder"] == [item]
    assert records[1]["_media"]["bilder"] == [item]
    assert records[0]["_media"]["bilder"] is not records[1]["_media"]["bilder"]
    prepared.cleanup()
```

Add to `core/tests/test_runner.py`, next to `test_zero_records_keep_media_stock_while_deletion_is_suppressed`. Reuse `seed_instance`, `write_quelle`, `write_places_geojson`, `place_feature` is already used by `write_places_geojson`, `source_by_id`, `tree_bytes`, `read_document`, `NOW`.

```python
STATIC_PLACES_YML = """\
id: places
name: Test Places
organisation:
  name: City
  website: https://example.org
adapter: geojson
url: file:places.geojson
public_url: https://data.example.org/dataset/places
frequenz: taeglich
entitaet: treffpunkt
external_id: properties.poi_id
mapping:
  titel: properties.name
  adresse: properties.adresse
  lat: _geojson.lat
  lon: _geojson.lon
  bilder:
    path: _media.bilder
media:
  type: static_image
  file: logo.png
  bild_herkunft: erlaubnis
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""

PNG_LOGO = b"\x89PNG\r\n\x1a\n" + b"shared-logo"


def test_static_image_is_published_once_for_every_record(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_places_geojson(fixtures, [("p1", "NBH Eins"), ("p2", "Verein Nachbarschaftshilfe")])
    instance = seed_instance(tmp_path / "inst")
    (instance / "quellen" / "logo.png").write_bytes(PNG_LOGO)
    write_quelle(instance, "places.yml", STATIC_PLACES_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    entry = source_by_id(report, "places")
    assert entry["media"] == {
        "status": "updated",
        "matched": 2,
        "selected": 2,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    published = instance / "data" / "bilder" / "places" / "logo.png"
    assert published.read_bytes() == PNG_LOGO
    for external_id, titel in (
        ("places:p1", "NBH Eins"),
        ("places:p2", "Verein Nachbarschaftshilfe"),
    ):
        doc = read_document(instance, external_id)
        assert doc["titel"]["de"] == titel
        assert doc["bilder"] == [
            {
                "bild_url": "/bilder/places/logo.png",
                "bild_herkunft": "erlaubnis",
            }
        ]
    before = tree_bytes(instance / "data")
    second, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )
    assert second == 0, second_report
    assert tree_bytes(instance / "data") == before


def test_static_image_empty_delivery_keeps_the_published_logo(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_places_geojson(fixtures, [("p1", "Platz A")])
    instance = seed_instance(tmp_path / "inst")
    (instance / "quellen" / "logo.png").write_bytes(PNG_LOGO)
    write_quelle(instance, "places.yml", STATIC_PLACES_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = tree_bytes(instance / "data")

    write_places_geojson(fixtures, [])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0, report
    entry = source_by_id(report, "places")
    assert entry["removed"] == 0
    assert entry["media"] == {
        "status": "preserved",
        "matched": 0,
        "selected": 0,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    assert tree_bytes(instance / "data") == before
```

The first runner test maps `titel` as a plain path on purpose. Spelling out `NBH` is Task 3. This task only proves the shared file.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `uv run --project core pytest core/tests/register/test_loader.py::test_loads_a_static_image_next_to_the_source core/tests/register/test_loader.py::test_static_image_rejects_an_unsafe_or_unreadable_file core/tests/register/test_loader.py::test_static_image_rejects_a_directory core/tests/media/test_static_images.py core/tests/test_runner.py::test_static_image_is_published_once_for_every_record core/tests/test_runner.py::test_static_image_empty_delivery_keeps_the_published_logo -v`

Expected: FAIL. The loader tests fail schema validation (`not valid under any of the given schemas`) or `ImportError` / `AttributeError` for `StaticImageMediaConfig`. The media test fails importing `prepare_static_images`.

- [ ] **Step 4: Implement the media type**

Add to `core/schemas/quelle.json` `media.oneOf`, as a third branch:

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["type", "file", "bild_herkunft"],
  "properties": {
    "type": {"const": "static_image"},
    "file": {"type": "string", "minLength": 1},
    "bild_herkunft": {"type": "string", "minLength": 1}
  }
}
```

Add to `core/src/chreisplus/register/models.py`:

```python
@dataclass(frozen=True)
class StaticImageMediaConfig:
    type: str
    file: str
    bild_herkunft: str
```

Change `Source.media` to `MediaConfig | HttpImagesMediaConfig | StaticImageMediaConfig | None`.

In `core/src/chreisplus/register/loader.py`, change `_load_media` to take the YAML path and handle the new type before the ZIP branch:

```python
def _static_image_file(quelle_path: Path, raw_file: object) -> Path:
    if not isinstance(raw_file, str) or raw_file == "" or raw_file.startswith(("/", "\\")):
        raise ValueError("static_image file must be a relative path")
    relative = PurePosixPath(raw_file)
    if relative.is_absolute() or ".." in relative.parts or "\\" in raw_file:
        raise ValueError("static_image file must not contain '..'")
    root = quelle_path.parent.resolve()
    resolved = (quelle_path.parent / Path(raw_file)).resolve()
    if resolved != root and root not in resolved.parents:
        raise ValueError("static_image file must not contain '..'")
    if not resolved.is_file() or resolved.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"static_image file not found or not a PNG: {raw_file}")
    return resolved
```

Import `PurePosixPath` from `pathlib`. Call it from `_load_media` when `value["type"] == "static_image"` and return `StaticImageMediaConfig(type=value["type"], file=str(resolved), bild_herkunft=value["bild_herkunft"])`. Pass `path` from `load_quelle_file` into `_load_media(raw, path)`.

The directory case hits `not resolved.is_file()` and raises `static_image file not found or not a PNG`. That is the same message as a missing file and a non-PNG. The `..` message is `static_image file must not contain '..'`. The absolute-path message is `static_image file must be a relative path`.

Create `core/src/chreisplus/media/static_images.py`:

```python
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from chreisplus.media.zip_images import MediaStats, PreparedMedia, _remove_tree
from chreisplus.register.models import Source, StaticImageMediaConfig


def prepare_static_images(
    records: list[dict],
    source: Source,
    instance_dir: Path,
) -> PreparedMedia:
    media = source.media
    if not isinstance(media, StaticImageMediaConfig):
        raise TypeError("source must define static_image media")
    original = Path(media.file)
    filename = original.name
    target_dir = Path(instance_dir) / "data" / "bilder" / source.id
    bilder_root = target_dir.parent
    bilder_root.mkdir(parents=True, exist_ok=True)
    for leftover in bilder_root.glob(f".{source.id}.staging-*"):
        if leftover.is_dir():
            _remove_tree(leftover)
    staging_dir = Path(
        tempfile.mkdtemp(prefix=f".{source.id}.staging-", dir=bilder_root)
    )
    staging_dir.chmod(0o755)
    try:
        payload = original.read_bytes()
        (staging_dir / filename).write_bytes(payload)
        item = {
            "bild_url": f"/bilder/{source.id}/{filename}",
            "bild_quelle_url": None,
            "bild_herkunft": media.bild_herkunft,
            "bild_urheber": None,
        }
        for record in records:
            record["_media"] = {"bilder": [dict(item)]}
    except Exception:
        _remove_tree(staging_dir)
        raise
    count = len(records)
    return PreparedMedia(
        bilder_by_key={},
        staging_dir=staging_dir,
        target_dir=target_dir,
        stats=MediaStats(
            matched=count,
            selected=count,
            missing=0,
            orphaned=0,
            invalid=0,
        ),
    )
```

`os` is unused if `chmod` is on the Path. Drop the `os` import. `staging_dir.chmod` is a Path method.

In `core/src/chreisplus/runner.py` `_start_media`, import `StaticImageMediaConfig` and `prepare_static_images`. Branch before the ZIP `else`:

```python
        elif isinstance(source.media, StaticImageMediaConfig):
            prepared = prepare_static_images(records, source, instance_dir)
        else:
            payload = _fetch_media_with_timeout(source.media, fixtures_dir, http)
            prepared = prepare_zip_images(payload, records, source, instance_dir)
            for record in records:
                key = coerce_record_key(
                    get_by_dotted_path(record, source.media.record_key)
                )
                images = prepared.bilder_by_key.get(key) if key is not None else None
                if images:
                    record["_media"] = {"bilder": images}
```

The HTTP branch stays first. After the `if/elif/else`, the existing `return _MediaRun(..., prepared=prepared)` must still run for the static branch. Do not inject images again in the runner; `prepare_static_images` already did.

Leave `_hold_zero_selection_media` and the zero-record hold unchanged. An empty static delivery still prepares `status=updated` with zero counters, then the existing `if not observed and media.status == MEDIA_UPDATED: media.hold()` skips the commit and the prune flag stays false.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `uv run --project core pytest core/tests/register/test_loader.py::test_loads_a_static_image_next_to_the_source core/tests/register/test_loader.py::test_static_image_rejects_an_unsafe_or_unreadable_file core/tests/register/test_loader.py::test_static_image_rejects_a_directory core/tests/media/test_static_images.py core/tests/test_runner.py::test_static_image_is_published_once_for_every_record core/tests/test_runner.py::test_static_image_empty_delivery_keeps_the_published_logo core/tests/media/test_zip_images.py core/tests/media/test_http_images.py -v`

Expected: PASS. ZIP and HTTP tests stay green because their dispatch is unchanged.

- [ ] **Step 6: Lint and commit**

Run: `uv run --project core ruff check core/src/chreisplus/media/static_images.py core/src/chreisplus/register/loader.py core/src/chreisplus/register/models.py core/src/chreisplus/runner.py core/tests/register/test_loader.py core/tests/media/test_static_images.py core/tests/test_runner.py`

Expected: no findings.

```bash
git add core/schemas/quelle.json core/src/chreisplus/media/static_images.py core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/src/chreisplus/runner.py core/tests/register/test_loader.py core/tests/media/test_static_images.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
Publish one local PNG as the image of every record.

EOF
)"
```

---

### Task 3: Wire the Zürich Nachbarschaftshilfe source

**Files:**
- Create: `instance-zuerich/quellen/assets/nachbarschaft-zuerich.png`
- Modify: `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml`
- Modify: `core/fixtures/opendata/nachbarschaftshilfe.geojson` (first feature `name` only)
- Modify: `core/tests/test_zuerich_opendata_quellen_load.py`
- Modify: `core/tests/test_e2e_zuerich_opendata.py`
- Modify: `core/tests/live/test_zuerich_opendata_live.py`

**Interfaces:**
- Consumes: Task 1's `replace` expression and Task 2's `static_image` loader and publisher.
- Produces: the production source described in the global constraints. Both fixture Treffpunkte carry the logo. The fixture name `NBH Wiedikon` is stored as `Nachbarschaftshilfe Wiedikon`.

- [ ] **Step 1: Write the failing source assertions**

In `core/tests/test_zuerich_opendata_quellen_load.py`, replace the Nachbarschaftshilfe block that asserts `media is None` with:

```python
    from chreisplus.register.models import StaticImageMediaConfig

    assert isinstance(nachbarschaftshilfe.media, StaticImageMediaConfig)
    assert nachbarschaftshilfe.media.type == "static_image"
    assert nachbarschaftshilfe.media.file == str(
        (NACHBARSCHAFTSHILFE.parent / "assets" / "nachbarschaft-zuerich.png").resolve()
    )
    assert nachbarschaftshilfe.media.bild_herkunft == "erlaubnis"
    assert nachbarschaftshilfe.bildrechte == "urheberrecht-vorbehalten"
    assert nachbarschaftshilfe.lizenz == "cc0"
    assert nachbarschaftshilfe.mapping["titel"] == {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }
    assert nachbarschaftshilfe.mapping["bilder"] == {"path": "_media.bilder"}
```

Put the import at the top of the file with the other imports, not inside the test.

In `test_only_the_playground_titles_are_folded`, stop expecting the Nachbarschaftshilfe title to be the bare path. Change the loop to `(QUARTIERTREFF, PARK, JUGENDTREFF)` and add:

```python
    assert load_quelle_file(NACHBARSCHAFTSHILFE).mapping["titel"] == {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }
```

In `core/fixtures/opendata/nachbarschaftshilfe.geojson`, change the first feature's `name` from `Nachbarschaftshilfe Wiedikon` to `NBH Wiedikon`. Leave `Nachbarschaftshilfe Idaplatz` as it is.

In `core/tests/test_e2e_zuerich_opendata.py` `build_instance`, after the quelle files are written, copy the asset directory:

```python
    shutil.copytree(
        QUELLEN / "assets",
        instance / "quellen" / "assets",
    )
```

Replace this assertion:

```python
    assert "media" not in sources["stadt-zuerich-nachbarschaftshilfe"]
```

with:

```python
    assert sources["stadt-zuerich-nachbarschaftshilfe"]["media"] == {
        "status": "updated",
        "matched": len(nachbar_docs),
        "selected": len(nachbar_docs),
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    logo = (
        instance
        / "data"
        / "bilder"
        / "stadt-zuerich-nachbarschaftshilfe"
        / "nachbarschaft-zuerich.png"
    )
    assert logo.is_file()
    assert logo.read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
    by_external = nachbar_docs
    wiedikon = by_external["stadt-zuerich-nachbarschaftshilfe:nh-private"]
    assert wiedikon["titel"] == {"de": "Nachbarschaftshilfe Wiedikon"}
    idaplatz = by_external["stadt-zuerich-nachbarschaftshilfe:nh-ohne-adresse"]
    assert idaplatz["titel"] == {"de": "Nachbarschaftshilfe Idaplatz"}
    for doc in by_external.values():
        assert doc["bilder"] == [
            {
                "bild_url": (
                    "/bilder/stadt-zuerich-nachbarschaftshilfe/"
                    "nachbarschaft-zuerich.png"
                ),
                "bild_herkunft": "erlaubnis",
            }
        ]
        assert doc["lizenz"] == "cc0"
        assert doc["kategorien"] == ["lernen"]
```

`load_docs` already keys documents by `external_id`. The existing second-run byte comparison stays and now includes the logo file.

In `core/tests/live/test_zuerich_opendata_live.py` `build_instance`, copy the assets the same way:

```python
    shutil.copytree(
        INSTANCE_ZUERICH / "quellen" / "assets",
        instance / "quellen" / "assets",
    )
```

Replace `assert "media" not in sources[NACHBARSCHAFTSHILFE]` with:

```python
    nachbar_media = sources[NACHBARSCHAFTSHILFE]["media"]
    assert nachbar_media["status"] == "updated", report
    assert nachbar_media["selected"] == len(docs[NACHBARSCHAFTSHILFE]), report
    assert nachbar_media["missing"] == 0, report
    logo = (
        instance
        / "data"
        / "bilder"
        / NACHBARSCHAFTSHILFE
        / "nachbarschaft-zuerich.png"
    )
    assert logo.is_file()
    for doc in docs[NACHBARSCHAFTSHILFE]:
        titel = doc["titel"]["de"]
        assert "NBH" not in titel or "Nachbarschaftshilfe" in titel
        folded = titel.replace("Nachbarschaftshilfe", "")
        assert "NBH" not in folded, doc["external_id"]
        assert doc["bilder"] == [
            {
                "bild_url": f"/bilder/{NACHBARSCHAFTSHILFE}/nachbarschaft-zuerich.png",
                "bild_herkunft": "erlaubnis",
            }
        ]
```

The folded check is the live proof that no bounded `NBH` remains after the word Nachbarschaftshilfe is removed. `Verein Nachbarschaftshilfe Kreis 5` passes. `Förderverein Nachbarschaftshilfe Zürich` passes.

Do not run the live test in this task. It needs `CHREISPLUS_LIVE_OPENDATA=1` and the network.

- [ ] **Step 2: Run the offline tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_zuerich_opendata_quellen_load.py::test_all_zuerich_opendata_sources_load_without_network core/tests/test_zuerich_opendata_quellen_load.py::test_only_the_playground_titles_are_folded core/tests/test_e2e_zuerich_opendata.py::test_offline_zuerich_opendata_sources_import_idempotently -v`

Expected: FAIL because the YAML still has no `media` block and the title is still `properties.name`.

- [ ] **Step 3: Copy the logo and update the source**

Copy the supplied logo without recompressing it:

```bash
mkdir -p instance-zuerich/quellen/assets
cp "/Users/lars/.cursor/projects/Users-lars-Sites-chreisplus/assets/logo_2x-60b090a6-804a-488d-9391-08241cb753a5.png" \
  instance-zuerich/quellen/assets/nachbarschaft-zuerich.png
```

Confirm the copy starts with the PNG magic bytes:

```bash
python -c "p='instance-zuerich/quellen/assets/nachbarschaft-zuerich.png'; d=open(p,'rb').read(8); assert d==b'\\x89PNG\\r\\n\\x1a\\n', d"
```

In `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml`, replace `titel: properties.name` with:

```yaml
  titel:
    replace: properties.name
    from: "NBH"
    to: "Nachbarschaftshilfe"
  bilder:
    path: _media.bilder
```

Add this block after `defaults` and before `geo`:

```yaml
media:
  type: static_image
  file: assets/nachbarschaft-zuerich.png
  bild_herkunft: erlaubnis
```

Change `bildrechte: keine` to `bildrechte: urheberrecht-vorbehalten`. Leave `lizenz: cc0` and `defaults.kategorien: [lernen]`.

- [ ] **Step 4: Run the offline tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_zuerich_opendata_quellen_load.py core/tests/test_e2e_zuerich_opendata.py core/tests/transform/test_mapping_expressions.py core/tests/media/test_static_images.py -v`

Expected: PASS. The e2e second run stays byte-identical, including the one logo file.

- [ ] **Step 5: Lint and commit**

Run: `uv run --project core ruff check core/tests/test_zuerich_opendata_quellen_load.py core/tests/test_e2e_zuerich_opendata.py core/tests/live/test_zuerich_opendata_live.py`

Expected: no findings.

```bash
git add instance-zuerich/quellen/assets/nachbarschaft-zuerich.png \
  instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml \
  core/fixtures/opendata/nachbarschaftshilfe.geojson \
  core/tests/test_zuerich_opendata_quellen_load.py \
  core/tests/test_e2e_zuerich_opendata.py \
  core/tests/live/test_zuerich_opendata_live.py
git commit -m "$(cat <<'EOF'
Spell out NBH and attach the Nachbarschaft Zürich logo.

EOF
)"
```
