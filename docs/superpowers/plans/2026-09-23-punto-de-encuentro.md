# Punto de Encuentro Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `adapter: manuell` (inline YAML `records`) and connect Punto de Encuentro as one Treffpunkt plus one crawl agenda with listing images.

**Architecture:** Manuell `fetch` returns `copy.deepcopy` of `source.records` and never hits HTTP. Crawl listing applies optional top-level `exclude` per item node before selectors so the Copiar-`input` never lands in titles. Two `instance-zuerich` YAML files plus a frozen HTML fixture; `karte_datum` and `http_images` stay the existing generic paths.

**Tech Stack:** Python 3.12, selectolax, jsonschema Draft 2020-12, pytest, `uv run --project core pytest`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-23-punto-de-encuentro-design.md`
- Vocabulary: Aktivität and Treffpunkt only.
- `core/src/chreisplus/` stays free of Zürich marketing copy (no «Punto», no `puntodeencuentro` strings in core library modules).
- Do not recreate licence files. Do not touch `core/web/`.
- Do not implement manuell as REST-over-`url`.
- Do not add a manuell Quelle to `core/beispiel-stadt`.
- Do not fetch `puntodeencuentro.ch` in tests.
- No Treffpunkt image in this slice.
- `frequenz: manuell` is not used on the two Punto files (`is_due("manuell")` stays never).
- Default category is `treffen`. Canonical Treffpunkt id is `tp_punto-de-encuentro` via mapping slug `punto-de-encuentro`.
- Join `weblokalisierung` with `separator: ""`.
- Implementation branch: `feat/punto-de-encuentro` from `main` (not `feat/activity-when-rail`). Cherry-pick or recopy the spec file from `docs/superpowers/specs/2026-09-23-punto-de-encuentro-design.md` if it is missing on `main`.
- Do not stage unrelated dirty files. If `git` fails with an Xcode license error, skip the commit step, leave files, quote the error.

---

## File Map

- Create: `core/tests/adapters/test_manuell.py`
- Create: `core/fixtures/punto-de-encuentro-agenda.html`
- Create: `core/tests/test_zuerich_punto_quellen_load.py`
- Create: `instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml`
- Create: `instance-zuerich/quellen/punto-de-encuentro.yml`
- Modify: `core/schemas/quelle.json` (`records` property + manuell `allOf`; crawl `exclude`)
- Modify: `core/src/chreisplus/register/models.py` (`records`, `exclude` on `Source`)
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/src/chreisplus/adapters/manuell.py`
- Modify: `core/src/chreisplus/adapters/crawl.py` (`_extract_page` listing exclude)
- Modify: `core/tests/register/test_loader.py`
- Modify: `core/tests/adapters/test_crawl.py`
- Modify: `core/tests/test_runner.py` (broken REST stand-in)
- Modify: `core/tests/test_cli.py` (broken REST stand-in)
- Modify: `core/tests/test_e2e_beispiel_stadt.py` (broken REST stand-in)
- Delete: `core/tests/adapters/test_stubs.py` (only `test_manuell_stub`)
- Unchanged: `core/src/chreisplus/adapters/registry.py` (already maps `manuell`)

---

### Task 1: Broken-REST stand-in (unblocks manuell)

**Files:**
- Modify: `core/tests/test_runner.py`
- Modify: `core/tests/test_cli.py`
- Modify: `core/tests/test_e2e_beispiel_stadt.py`

**Interfaces:**
- Consumes: existing `run()` / CLI; `file:` REST via `adapters/files.py` (`Path.read_bytes` → `FileNotFoundError`)
- Produces: tests that still assert `source_failed` / exit 1 / unchanged `data/` without calling `adapter: manuell`

- [ ] **Step 1: Replace `MANUELL_YML` in `core/tests/test_runner.py`**

Replace the block at lines 49–64 with:

```python
BROKEN_REST_YML = """\
id: crawl-src
name: Crawl
organisation:
  name: Crawl Org
adapter: rest
url: file:does-not-exist.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""
```

Replace every `MANUELL_YML` in this file with `BROKEN_REST_YML`.

Rename `test_manuell_source_failed_with_alert` to `test_missing_rest_payload_source_failed_with_alert`. Keep assertions (`status == "failed"`, `source_failed` alert, no `data` json).

In `test_adapter_error_leaves_files_and_skips_source_runs`, replace

```python
    write_quelle(
        instance, "orte.yml", ORTE_YML.replace("adapter: rest", "adapter: manuell")
    )
```

with

```python
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("file:treffpunkte.json", "file:does-not-exist.json"),
    )
```

Leave `test_partial_failure_exit_0` assertions as they are; it already writes the stand-in plus `ORTE_YML` and expects `crawl-src` failed, `orte` ok, exit 0.

- [ ] **Step 2: Same stand-in in `core/tests/test_cli.py` and `core/tests/test_e2e_beispiel_stadt.py`**

In both files, replace `MANUELL_YML` with the same `BROKEN_REST_YML` string (id `crawl-src`, `adapter: rest`, `url: file:does-not-exist.json`).

Rename `test_manuell_adapter_keeps_existing_files_and_alerts` in `test_e2e_beispiel_stadt.py` to `test_missing_rest_payload_keeps_existing_files_and_alerts`. Keep `tree_bytes` equality, `code == 1`, `source_failed` alerts.

`test_cli_all_due_failed_exit_1` stays named; it already writes `crawl.yml` with the stand-in and expects exit 1.

- [ ] **Step 3: Run the rewritten tests (must still pass while manuell is a stub)**

```bash
uv run --project core pytest \
  core/tests/test_runner.py::test_missing_rest_payload_source_failed_with_alert \
  core/tests/test_runner.py::test_partial_failure_exit_0 \
  core/tests/test_runner.py::test_adapter_error_leaves_files_and_skips_source_runs \
  core/tests/test_cli.py::test_cli_all_due_failed_exit_1 \
  core/tests/test_e2e_beispiel_stadt.py::test_missing_rest_payload_keeps_existing_files_and_alerts \
  -q
```

Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add core/tests/test_runner.py core/tests/test_cli.py core/tests/test_e2e_beispiel_stadt.py
git commit -m "$(cat <<'EOF'
test: stop using manuell as the crashing adapter stand-in.

Point those runner and CLI cases at a missing REST file so adapter: manuell can return records.
EOF
)"
```

---

### Task 2: Register `records` and listing `exclude`

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Test: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: existing `validate_quelle` / `load_quelle_file`
- Produces: `Source.records: tuple[dict[str, Any], ...]` (default `()`), `Source.exclude: tuple[str, ...]` (default `()`); schema requires `records` iff `adapter == "manuell"` and allows top-level `exclude` iff `adapter == "crawl"`

- [ ] **Step 1: Write failing loader tests**

Append to `core/tests/register/test_loader.py`:

```python
MANUELL = """
id: hand
name: Hand
organisation:
  name: Org
  website: https://example.org
adapter: manuell
url: https://example.org/
frequenz: monatlich
entitaet: treffpunkt
external_id: id
records:
  - id: one
    titel: One
mapping:
  titel: titel
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_loads_manuell_records(tmp_path: Path):
    path = tmp_path / "hand.yml"
    path.write_text(MANUELL, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "manuell"
    assert source.records == ({"id": "one", "titel": "One"},)


def test_manuell_requires_records():
    raw = yaml.safe_load(MANUELL)
    del raw["records"]
    assert validate_quelle(raw)


def test_manuell_rejects_empty_records():
    raw = yaml.safe_load(MANUELL)
    raw["records"] = []
    assert validate_quelle(raw)


def test_non_manuell_forbids_records():
    raw = yaml.safe_load(MIN)
    raw["records"] = [{"id": "x"}]
    assert validate_quelle(raw)


def test_loads_crawl_listing_exclude(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(CRAWL + "\nexclude:\n  - input\n", encoding="utf-8")
    source = load_quelle_file(path)
    assert source.exclude == ("input",)


def test_non_crawl_forbids_listing_exclude():
    raw = yaml.safe_load(MIN)
    raw["exclude"] = ["input"]
    assert validate_quelle(raw)
```

`MIN` and `CRAWL` already exist in that file. `validate_quelle` returns a non-empty error list when invalid.

- [ ] **Step 2: Run tests to verify they fail**

```bash
uv run --project core pytest \
  core/tests/register/test_loader.py::test_loads_manuell_records \
  core/tests/register/test_loader.py::test_manuell_requires_records \
  core/tests/register/test_loader.py::test_manuell_rejects_empty_records \
  core/tests/register/test_loader.py::test_non_manuell_forbids_records \
  core/tests/register/test_loader.py::test_loads_crawl_listing_exclude \
  core/tests/register/test_loader.py::test_non_crawl_forbids_listing_exclude \
  -q
```

Expected: FAIL (`load_quelle_file` TypeError extra keys, or schema does not require `records`, or `Source` has no `records`/`exclude`)

- [ ] **Step 3: Schema**

In `core/schemas/quelle.json` `properties`, add after `records_path` (or next to `query`):

```json
    "records": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "minProperties": 1
      }
    },
    "exclude": {
      "type": "array",
      "items": {"type": "string", "minLength": 1}
    },
```

In the crawl `allOf` `else.properties`, add `"exclude": false`.

Append a third `allOf` item:

```json
    {
      "if": {
        "properties": {"adapter": {"const": "manuell"}},
        "required": ["adapter"]
      },
      "then": {
        "required": ["records"]
      },
      "else": {
        "properties": {
          "records": false
        }
      }
    }
```

Do not put `exclude` in the crawl `then.required` list; it is optional.

- [ ] **Step 4: Model + loader**

In `core/src/chreisplus/register/models.py` on `Source`, add after `adapter_timeout_s`:

```python
    records: tuple[dict[str, Any], ...] = ()
    exclude: tuple[str, ...] = ()
```

`Any` is already imported.

In `load_quelle_file` in `core/src/chreisplus/register/loader.py`, pass:

```python
        records=tuple(raw.get("records") or ()),
        exclude=tuple(raw.get("exclude") or ()),
```

- [ ] **Step 5: Re-run loader tests**

```bash
uv run --project core pytest core/tests/register/test_loader.py -q
```

Expected: PASS (entire file, including existing crawl/graphql cases)

- [ ] **Step 6: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
feat: load manuell records and crawl listing exclude.

Register YAML can carry inline records for manuell sources and optional listing exclude selectors for crawl.
EOF
)"
```

---

### Task 3: Manuell adapter

**Files:**
- Create: `core/tests/adapters/test_manuell.py`
- Modify: `core/src/chreisplus/adapters/manuell.py`
- Delete: `core/tests/adapters/test_stubs.py`

**Interfaces:**
- Consumes: `Source.records` from Task 2; `registry.fetch` already calls `manuell.fetch`
- Produces: `manuell.fetch(source, fixtures_dir, http=None) -> list[dict]` as `copy.deepcopy(list(source.records))`; ignores `fixtures_dir` and `http`

- [ ] **Step 1: Write failing unit tests**

Create `core/tests/adapters/test_manuell.py`:

```python
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source


def _src(records: tuple[dict, ...]) -> Source:
    return Source(
        id="hand",
        name="hand",
        organisation={"name": "Org", "website": "https://example.org"},
        adapter="manuell",
        url="https://example.org/",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="id",
        mapping={"titel": "titel"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        records=records,
    )


def test_fetch_returns_records():
    source = _src(({"id": "one", "titel": "One"},))
    rows = fetch(source, Path("/tmp"))
    assert rows == [{"id": "one", "titel": "One"}]


def test_fetch_does_not_mutate_source_records():
    source = _src(({"id": "one", "titel": "One"},))
    rows = fetch(source, Path("/tmp"))
    rows[0]["titel"] = "Changed"
    rows.append({"id": "two"})
    assert source.records == ({"id": "one", "titel": "One"},)
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
uv run --project core pytest core/tests/adapters/test_manuell.py -q
```

Expected: FAIL with `NotImplementedError: adapter 'manuell' is not implemented`

- [ ] **Step 3: Implement `manuell.fetch`**

Replace `core/src/chreisplus/adapters/manuell.py` with:

```python
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    del fixtures_dir, http
    return copy.deepcopy(list(source.records))
```

- [ ] **Step 4: Delete the stub test**

Delete `core/tests/adapters/test_stubs.py` (it only contains `test_manuell_stub`).

- [ ] **Step 5: Run manuell tests plus Task 1 stand-ins**

```bash
uv run --project core pytest \
  core/tests/adapters/test_manuell.py \
  core/tests/test_runner.py::test_missing_rest_payload_source_failed_with_alert \
  core/tests/test_cli.py::test_cli_all_due_failed_exit_1 \
  -q
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/adapters/manuell.py core/tests/adapters/test_manuell.py
git rm core/tests/adapters/test_stubs.py
git commit -m "$(cat <<'EOF'
feat: return inline records from the manuell adapter.

Operator-authored YAML records become adapter output without HTTP or file payloads.
EOF
)"
```

---

### Task 4: Crawl listing `exclude`

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py`
- Test: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Consumes: `Source.exclude` from Task 2
- Produces: `_extract_page(..., exclude: tuple[str, ...] = ())` decomposes matching descendants **on each item node** before selectors; `_fetch_primary` and both `_fetch_wordpress_ajax` `_extract_page` calls pass `exclude=source.exclude`; enrichment `_extract_page` does **not** pass listing exclude

- [ ] **Step 1: Write the failing crawl test**

Append to `core/tests/adapters/test_crawl.py`:

```python
def test_listing_exclude_strips_copiar_input(tmp_path: Path):
    html = (
        "<div id='521' style='border: 1px solid #000'>"
        "<h3>Open Mic (<input type='button' value='Copiar enlace'>)</h3>"
        "<p><b>01.10.2026 19:00</b></p>"
        "</div>"
    )
    page = tmp_path / "agenda.html"
    page.write_text(html, encoding="utf-8")
    source = _src(
        url="file:agenda.html",
        item_selector="div[id]",
        exclude=("input",),
        selectors={"title": "h3", "id": "::attr(id)"},
    )
    rows = fetch(source, tmp_path)
    assert rows == [{"id": "521", "title": "Open Mic ( )"}]
    assert "Copiar" not in rows[0]["title"]
```

`_src` already merges `**kwargs` into `Source`. Title text after decompose may keep empty parentheses; assert no `Copiar`. If selectolax collapses whitespace to `Open Mic ()` or `Open Mic ( )`, assert with the actual string in Step 4 after you see the first failure/pass — do not keep `Copiar`. First run of Step 2 should fail because `exclude` is ignored (title contains `Copiar enlace`).

- [ ] **Step 2: Run the new test**

```bash
uv run --project core pytest core/tests/adapters/test_crawl.py::test_listing_exclude_strips_copiar_input -q
```

Expected: FAIL (`Copiar` still in `title` because `_extract_page` ignores `source.exclude`)

- [ ] **Step 3: Implement listing exclude**

Change `_apply_exclude` first parameter annotation from `HTMLParser` to `Any` (already imported) so it accepts item nodes that expose `.css()`.

Change `_extract_page` to:

```python
def _extract_page(
    html: bytes,
    item_selector: str,
    selectors: dict[str, str],
    *,
    page_url: str,
    exclude: tuple[str, ...] = (),
) -> list[dict[str, Any]]:
    tree = HTMLParser(html)
    rows: list[dict[str, Any]] = []
    try:
        nodes = tree.css(item_selector)
    except Exception as exc:
        raise ValueError(f"invalid item_selector {item_selector!r}") from exc
    for node in nodes:
        _apply_exclude(node, exclude)
        row: dict[str, Any] = {}
        for key, spec in selectors.items():
            row[key] = _extract_field(node, spec, page_url)
        rows.append(row)
    return rows
```

Pass `exclude=source.exclude` at the three listing call sites (the `while` loop in `_fetch_primary`, and both `_extract_page` calls in `_fetch_wordpress_ajax`). Leave the enrichment call without `exclude`.

- [ ] **Step 4: Re-run the new test and the crawl file**

```bash
uv run --project core pytest core/tests/adapters/test_crawl.py::test_listing_exclude_strips_copiar_input -q
```

If the exact `title` string is `Open Mic ()` rather than `Open Mic ( )`, update the equality assertion to the observed string and keep `assert "Copiar" not in rows[0]["title"]`.

```bash
uv run --project core pytest core/tests/adapters/test_crawl.py -q
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py
git commit -m "$(cat <<'EOF'
feat: exclude listing nodes before crawl field extraction.

Crawl sources can drop Copiar-style controls from item HTML without a follow page.
EOF
)"
```

---

### Task 5: Punto YAML, fixture, Zürich load tests

**Files:**
- Create: `core/fixtures/punto-de-encuentro-agenda.html`
- Create: `instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml`
- Create: `instance-zuerich/quellen/punto-de-encuentro.yml`
- Create: `core/tests/test_zuerich_punto_quellen_load.py`

**Interfaces:**
- Consumes: manuell + crawl exclude + `karte_datum` termine path + `http_images` mapping `_media.bilder`
- Produces: live Quellen that `load_quelle_file` accepts; fixture crawl ≥2 rows with numeric ids, no Copiar in titles, `uploads/` image URL, datetime `DD.MM.YYYY HH:MM`

- [ ] **Step 1: Write the fixture HTML**

Create `core/fixtures/punto-de-encuentro-agenda.html` with two cards that match `div[id][style*="border: 1px solid"]`. Keep the Copiar `input` in the raw `h3`. One card has a relative `img`.

```html
<!DOCTYPE html>
<html lang="es"><head><title>Punto de Encuentro</title></head><body>
<div id="521" style="border: 1px solid #000; padding-left: 10px; text-align: center;">
  <h3>Ricordiamo insieme a Bruno Cannellotto (<input type="button" value="Copiar enlace">)</h3>
  <p><b>23.09.2026 19:00</b></p>
  <p>Gemeinsam Gedenken<br><a href="uploads/flyer-521.jpeg"><img src="uploads/flyer-521.jpeg" width="300"></a></p>
</div>
<div id="495" style="border: 1px solid #000; padding-left: 10px; text-align: center;">
  <h3>Open Stage Nights (<input type="button" value="Copiar enlace">)</h3>
  <p><b>25.09.2026 19:30</b></p>
  <p>Copper Tongues Theatre presents Open Mic Nights.</p>
</div>
</body></html>
```

- [ ] **Step 2: Write both YAML files exactly as the spec §4.2 and §4.3**

`instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml` — copy the spec block (manuell, one record `id: punto`, slug const `punto-de-encuentro`, geo bounds 47.30–47.45 / 8.44–8.63, `bildrechte: keine`, no `media`).

`instance-zuerich/quellen/punto-de-encuentro.yml` — copy the spec block (`item_selector: 'div[id][style*="border: 1px solid"]'`, `exclude: [input]`, selectors `id` / `title` / `karte_datum` / `detail` / `image`, join weblokalisierung with empty separator, `treffpunkt_id` const `tp_punto-de-encuentro`, `media.http_images` limits 10485760 / 50 / 20971520, `bildrechte: urheberrecht-vorbehalten`).

For the join list, write mapping expressions as:

```yaml
  weblokalisierung:
    join:
      - const: "https://puntodeencuentro.ch/agenda.php#"
      - id
    separator: ""
```

- [ ] **Step 3: Write failing load tests**

Create `core/tests/test_zuerich_punto_quellen_load.py`:

```python
import re
from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import HttpImagesMediaConfig

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_punto_quellen_load():
    treffpunkt = load_quelle_file(
        INSTANCE / "quellen" / "punto-de-encuentro-treffpunkt.yml"
    )
    aktivitaet = load_quelle_file(INSTANCE / "quellen" / "punto-de-encuentro.yml")

    assert treffpunkt.adapter == "manuell"
    assert treffpunkt.entitaet == "treffpunkt"
    assert treffpunkt.records[0]["id"] == "punto"
    assert treffpunkt.mapping["slug"] == {"const": "punto-de-encuentro"}
    assert treffpunkt.geo is not None
    assert treffpunkt.geo.required is True
    assert treffpunkt.bildrechte == "keine"
    assert treffpunkt.media is None

    assert aktivitaet.adapter == "crawl"
    assert aktivitaet.entitaet == "aktivitaet"
    assert aktivitaet.exclude == ("input",)
    assert aktivitaet.mapping["treffpunkt_id"] == {"const": "tp_punto-de-encuentro"}
    assert isinstance(aktivitaet.media, HttpImagesMediaConfig)
    assert aktivitaet.media.url_path == "image"
    assert aktivitaet.media.limit == 1
    assert aktivitaet.media.bild_herkunft == "quelle"


def test_punto_agenda_fixture_crawl():
    source = load_quelle_file(INSTANCE / "quellen" / "punto-de-encuentro.yml")
    rows = fetch(replace(source, url="file:punto-de-encuentro-agenda.html"), FIXTURES)

    assert len(rows) >= 2
    ids = {row["id"] for row in rows}
    assert "521" in ids
    assert "495" in ids
    for row in rows:
        assert row["id"].isdigit()
        assert row["title"]
        assert "Copiar" not in row["title"]
        assert re.fullmatch(r"\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}", row["karte_datum"])
    assert any(row.get("image") and "uploads/" in row["image"] for row in rows)
    assert any(row.get("detail") for row in rows)


def test_punto_treffpunkt_manuell_fetch():
    source = load_quelle_file(
        INSTANCE / "quellen" / "punto-de-encuentro-treffpunkt.yml"
    )
    rows = fetch(source, FIXTURES)
    assert rows == [
        {
            "id": "punto",
            "titel": "Punto de Encuentro",
            "adresse": "Josefstrasse 102, 8005 Zürich",
            "website": "https://puntodeencuentro.ch/",
        }
    ]
```

- [ ] **Step 4: Run the new tests**

```bash
uv run --project core pytest core/tests/test_zuerich_punto_quellen_load.py -q
```

Expected: PASS if YAML matches schema and selectors hit the fixture. If `detail` is None, the `p:nth-of-type(2)::html` selector missed — keep the field name `detail` and adjust only the CSS in the YAML (spec §4.3). If `item_selector` matches zero nodes, the style substring must match the fixture (`border: 1px solid`).

- [ ] **Step 5: Commit**

```bash
git add \
  core/fixtures/punto-de-encuentro-agenda.html \
  instance-zuerich/quellen/punto-de-encuentro-treffpunkt.yml \
  instance-zuerich/quellen/punto-de-encuentro.yml \
  core/tests/test_zuerich_punto_quellen_load.py
git commit -m "$(cat <<'EOF'
feat: connect Punto de Encuentro as manuell Treffpunkt and crawl agenda.

Josefstrasse 102 is a stable treffpunkt id; agenda cards carry start, copy, optional flyer, and fragment links.
EOF
)"
```

---

### Task 6: Acceptance suite

**Files:** none new unless Task 5 selectors needed a YAML-only fix (commit that in Task 5)

**Interfaces:**
- Consumes: all previous tasks
- Produces: spec §9 green

- [ ] **Step 1: Run the spec acceptance command**

```bash
uv run --project core pytest \
  core/tests/adapters/test_manuell.py \
  core/tests/adapters/test_crawl.py \
  core/tests/register/test_loader.py \
  core/tests/test_zuerich_punto_quellen_load.py \
  core/tests/test_cli.py \
  core/tests/test_runner.py \
  core/tests/test_e2e_beispiel_stadt.py \
  -q
```

`test_stubs.py` is gone; do not list it. Expected: PASS

- [ ] **Step 2: Confirm register load of the instance folder**

```bash
uv run --project core python -c "
from pathlib import Path
from chreisplus.register.loader import load_register
ids = {s.id for s in load_register(Path('instance-zuerich'))}
assert 'punto-de-encuentro' in ids
assert 'punto-de-encuentro-treffpunkt' in ids
print('ok', len(ids))
"
```

Expected: prints `ok` and a count; no schema error.

- [ ] **Step 3: Commit only if Step 1–2 forced extra fixes**

If YAML/CSS needed a change after the acceptance run, commit it:

```bash
git add instance-zuerich/quellen/punto-de-encuentro.yml
git commit -m "$(cat <<'EOF'
fix: align Punto agenda selectors with the frozen listing fixture.

Keep crawl field names and only adjust CSS so CI extracts ids, titles, and datetimes.
EOF
)"
```

If nothing changed, skip the commit.

---

## Spec coverage (self-review)

| Spec | Task |
|------|------|
| §3.1 manuell deepcopy, no HTTP | 3 |
| §3.2 listing exclude per item | 4 |
| §4.1 schema records/exclude | 2 |
| §4.2 Treffpunkt YAML + slug | 5 |
| §4.3 agenda YAML + images mapping | 5 |
| §4.4 fixture | 5 |
| §5 no Treffpunkt image | 5 (`media is None`) |
| §6 empty records = load error | 2 |
| §7 crash stand-in REST | 1 |
| §8 unit/loader/crawl/zürich tests | 2–5 |
| §9 acceptance pytest + load_register | 6 |
| No `core/web/`, no beispiel-stadt manuell Quelle, no live fetch | Global + Task 5 |
| Follow-up Treffpunkt image | omitted |

No `TBD` / `TODO` / «similar to Task N» leftovers. `Source.records` / `Source.exclude` names match Tasks 2–5. Registry is not modified; `manuell.fetch` is already registered.
