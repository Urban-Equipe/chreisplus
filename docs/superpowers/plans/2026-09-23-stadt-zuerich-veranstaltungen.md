# Stadt Zürich Kalender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Den öffentlichen Stadt-Zürich-Kalender (`GET /stzh/search`) als eine REST-Quelle importieren: eine Aktivität pro Event-Seite, Rubriken gemappt, Listing-Bilder lokal.

**Architecture:** REST liest JSON-Objekte via `records_path`, hängt `params`/`zeitraum` an den GET, fährt `variants` (ungefiltert + 15 Rubriken), merged nach Event-Pfad und schreibt `occurrences`. Die Transform macht daraus `start`/`ende` oder Anzeige-`wiederholung`. Bilder über bestehendes `http_images`.

**Tech Stack:** Python 3.12, stdlib `json`/`urllib`/`datetime`, jsonschema Draft 2020-12, pytest, `uv run --project core pytest`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-23-stadt-zuerich-veranstaltungen-design.md`
- Vocabulary: Aktivität and Treffpunkt only (Quellen-Name darf «Veranstaltungen» enthalten).
- `core/src/chreisplus/` stays free of Zürich marketing copy and of Stadt-Rubrik slugs (`events:category/…`, «Ausstellung»).
- Do not recreate licence files. Do not touch `core/web/`.
- Do not add a ninth adapter. Do not Follow detail pages. Do not generate RRULE.
- Do not fetch `www.stadt-zuerich.ch` in tests.
- Array REST without `records_path` stays valid (`beispiel-stadt` unchanged).
- Keep crawl `exclude` and manuell `records` `allOf` blocks.
- `zeitraum.von` is only `heute`; `zeitraum.bis` is only `P3M`.
- Implementation branch: `feat/stadt-zuerich-veranstaltungen` from `main`.
- Do not stage unrelated dirty files. If `git` fails with an Xcode license error, skip the commit step, leave files, quote the error.

---

## File Map

- Create: `core/src/chreisplus/adapters/flatten.py`
- Create: `instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml`
- Create: `core/fixtures/stadt-zuerich-search.json`
- Create: `core/fixtures/stadt-zuerich-veranstaltungen.json`
- Create: `core/tests/test_zuerich_veranstaltungen_quellen_load.py`
- Create: `core/tests/test_e2e_zuerich_veranstaltungen.py`
- Modify: `core/schemas/quelle.json` (`params`, `zeitraum`, `variants`, `merge`; split GraphQL `records_path`)
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`
- Modify: `core/src/chreisplus/adapters/graphql.py` (use shared flatten)
- Modify: `core/src/chreisplus/adapters/rest.py`
- Modify: `core/src/chreisplus/adapters/registry.py` (`now` → rest)
- Modify: `core/src/chreisplus/runner.py` (`_fetch_with_timeout` passes `now`)
- Modify: `core/tests/adapters/test_rest.py`
- Modify: `core/src/chreisplus/transform/termine.py` (`apply_occurrences`)
- Modify: `core/tests/transform/test_termine.py`
- Modify: `core/src/chreisplus/transform/pipeline.py`

Unchanged: `core/web/`, `apply_termine` HTML parsing, `beispiel-stadt` goldens, GZ/Mitwirken YAMLs.

---

### Task 1: Register — REST `records_path` and new fields

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: existing `Source`, `validate_quelle`, GraphQL `query`/`records_path`
- Produces: `Source.params: dict[str, str] | None`, `Source.zeitraum: dict | None`, `Source.variants: tuple[dict, ...]`, `Source.merge: dict | None`; REST may set `records_path`; `query` still GraphQL-only

- [ ] **Step 1: Write the failing tests**

In `core/tests/register/test_loader.py` add after `test_non_graphql_forbids_query_and_records_path`:

```python
REST_MIN = """
id: search
name: Search
organisation:
  name: Org
  website: https://example.org
adapter: rest
url: https://example.org/search
frequenz: taeglich
entitaet: aktivitaet
external_id: path
records_path: results
params:
  limit: 1000
  q: ""
zeitraum:
  von: heute
  bis: P3M
  param_von: q_date
  param_bis: q_dateend
  format: "%d.%m.%Y"
variants:
  - {}
  - params:
      q_category: events:category/ausstellung
    inject:
      rubrik: Ausstellung
merge:
  key: href
  strip_query: true
  occurrences:
    start: eventDateStart
    ende: eventDateEnd
  strip_prefixes:
    eventLocation: "(weitere Daten vorhanden)"
mapping:
  titel: heading
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_rest_allows_records_path_forbids_query():
    raw = yaml.safe_load(REST_MIN)
    assert validate_quelle(raw) == []
    raw["query"] = "{ ping }"
    assert validate_quelle(raw)


def test_rest_variants_require_merge_and_records_path():
    raw = yaml.safe_load(REST_MIN)
    del raw["merge"]
    assert validate_quelle(raw)
    raw = yaml.safe_load(REST_MIN)
    del raw["records_path"]
    assert validate_quelle(raw)


def test_loads_rest_search_fields(tmp_path: Path):
    path = tmp_path / "search.yml"
    path.write_text(REST_MIN, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.records_path == "results"
    assert source.params == {"limit": "1000", "q": ""}
    assert source.zeitraum == {
        "von": "heute",
        "bis": "P3M",
        "param_von": "q_date",
        "param_bis": "q_dateend",
        "format": "%d.%m.%Y",
    }
    assert len(source.variants) == 2
    assert source.variants[0] == {"params": {}, "inject": {}}
    assert source.variants[1]["params"] == {
        "q_category": "events:category/ausstellung"
    }
    assert source.variants[1]["inject"] == {"rubrik": "Ausstellung"}
    assert source.merge["key"] == "href"
    assert source.merge["occurrences"]["start"] == "eventDateStart"
```

Keep `test_non_graphql_forbids_query_and_records_path` (ICS still rejects both).

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/register/test_loader.py::test_rest_allows_records_path_forbids_query core/tests/register/test_loader.py::test_rest_variants_require_merge_and_records_path core/tests/register/test_loader.py::test_loads_rest_search_fields -v`

Expected: FAIL (`Additional properties are not allowed` / `params` not on `Source`)

- [ ] **Step 3: Schema**

In `core/schemas/quelle.json` `properties`, after `records_path`, add:

```json
    "params": {
      "type": "object",
      "additionalProperties": {
        "type": ["string", "number", "boolean"]
      }
    },
    "zeitraum": {
      "type": "object",
      "additionalProperties": false,
      "required": ["von", "bis", "param_von", "param_bis", "format"],
      "properties": {
        "von": { "const": "heute" },
        "bis": { "const": "P3M" },
        "param_von": { "type": "string", "minLength": 1 },
        "param_bis": { "type": "string", "minLength": 1 },
        "format": { "type": "string", "minLength": 1 }
      }
    },
    "variants": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "params": {
            "type": "object",
            "additionalProperties": {
              "type": ["string", "number", "boolean"]
            }
          },
          "inject": {
            "type": "object",
            "additionalProperties": { "type": "string" }
          }
        }
      }
    },
    "merge": {
      "type": "object",
      "additionalProperties": false,
      "required": ["key", "occurrences"],
      "properties": {
        "key": { "type": "string", "minLength": 1 },
        "strip_query": { "type": "boolean" },
        "occurrences": {
          "type": "object",
          "additionalProperties": false,
          "required": ["start", "ende"],
          "properties": {
            "start": { "type": "string", "minLength": 1 },
            "ende": { "type": "string", "minLength": 1 }
          }
        },
        "strip_prefixes": {
          "type": "object",
          "additionalProperties": { "type": "string", "minLength": 1 }
        }
      }
    },
```

Replace the GraphQL `allOf` item (the one with `query`/`records_path`) with three items. Leave crawl and manuell blocks unchanged:

```json
    {
      "if": {
        "properties": { "adapter": { "const": "graphql" } },
        "required": ["adapter"]
      },
      "then": {
        "required": ["query", "records_path"]
      },
      "else": {
        "properties": { "query": false }
      }
    },
    {
      "if": {
        "properties": { "adapter": { "enum": ["graphql", "rest"] } },
        "required": ["adapter"]
      },
      "then": {},
      "else": {
        "properties": { "records_path": false }
      }
    },
    {
      "if": {
        "properties": { "adapter": { "const": "rest" } },
        "required": ["adapter"]
      },
      "then": {
        "allOf": [
          {
            "if": { "required": ["variants"] },
            "then": { "required": ["merge", "records_path"] }
          },
          {
            "if": { "required": ["merge"] },
            "then": { "required": ["records_path"] }
          }
        ]
      },
      "else": {
        "properties": {
          "params": false,
          "zeitraum": false,
          "variants": false,
          "merge": false
        }
      }
    },
```

- [ ] **Step 4: Model and loader**

On `Source` after `exclude`:

```python
    params: dict[str, str] | None = None
    zeitraum: dict | None = None
    variants: tuple[dict, ...] = ()
    merge: dict | None = None
```

In `loader.py`:

```python
def _as_query_params(raw: object) -> dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    out: dict[str, str] = {}
    for key, value in raw.items():
        if isinstance(value, bool):
            out[str(key)] = "true" if value else "false"
        elif value is None:
            out[str(key)] = ""
        else:
            out[str(key)] = str(value)
    return out


def _load_variants(raw: dict) -> tuple[dict, ...]:
    items = raw.get("variants")
    if not items:
        return ()
    loaded: list[dict] = []
    for item in items:
        loaded.append(
            {
                "params": _as_query_params(item.get("params") or {}),
                "inject": {
                    str(key): str(value)
                    for key, value in (item.get("inject") or {}).items()
                },
            }
        )
    return tuple(loaded)
```

Pass into `Source(...)`:

```python
        params=_as_query_params(raw["params"]) if "params" in raw else None,
        zeitraum=raw.get("zeitraum"),
        variants=_load_variants(raw),
        merge=raw.get("merge"),
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/register/test_loader.py -v`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py \
  core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
feat: allow REST records_path, params, variants, and merge.

EOF
)"
```

---

### Task 2: Shared flatten + REST object payload

**Files:**
- Create: `core/src/chreisplus/adapters/flatten.py`
- Create: `core/fixtures/stadt-zuerich-search.json`
- Modify: `core/src/chreisplus/adapters/graphql.py`
- Modify: `core/src/chreisplus/adapters/rest.py`
- Modify: `core/tests/adapters/test_rest.py`

**Interfaces:**
- Consumes: GraphQL `_flatten` behaviour
- Produces: `flatten_records(data: dict[str, Any], path: str) -> list[dict[str, Any]]`; `rest.fetch(..., now=None)` reads `records_path` from the document root

- [ ] **Step 1: Write the failing tests**

Create `core/fixtures/stadt-zuerich-search.json`:

```json
{
  "results": [
    {
      "heading": "Alpha",
      "href": "/de/alpha.html"
    }
  ],
  "meta": { "total": 1 },
  "error": false
}
```

In `core/tests/adapters/test_rest.py` add a helper and tests (keep `test_rest_treffpunkt_id`):

```python
import json

import pytest

from chreisplus.adapters.rest import fetch as rest_fetch


def _source(**overrides) -> Source:
    data = dict(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="rest",
        url="file:treffpunkte.json",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="path",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        public_url="https://www.example.org/kalender.html",
    )
    data.update(overrides)
    return Source(**data)


def test_rest_records_path_reads_object_results():
    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
    )
    rows = fetch(src, FIXTURES)
    assert len(rows) == 1
    assert rows[0]["heading"] == "Alpha"


def test_rest_array_without_records_path_still_works():
    rows = fetch(_source(url="file:treffpunkte.json"), FIXTURES)
    assert rows[0]["id"] == "park-1"


def test_rest_truncation_raises(tmp_path: Path):
    payload = {
        "results": [{"heading": "A"}],
        "meta": {"total": 3},
        "error": False,
    }
    (tmp_path / "cut.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _source(url="file:cut.json", records_path="results")
    with pytest.raises(ValueError, match="truncated"):
        rest_fetch(src, tmp_path)


def test_rest_error_flag_raises(tmp_path: Path):
    (tmp_path / "err.json").write_text(
        json.dumps({"results": [], "error": True}), encoding="utf-8"
    )
    src = _source(url="file:err.json", records_path="results")
    with pytest.raises(ValueError, match="error"):
        rest_fetch(src, tmp_path)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py -v`

Expected: FAIL (`REST payload must be a JSON array` on the object fixture)

- [ ] **Step 3: Flatten helper and REST/GraphQL**

Create `core/src/chreisplus/adapters/flatten.py`:

```python
from __future__ import annotations

from typing import Any


def flatten_records(data: dict[str, Any], path: str) -> list[dict[str, Any]]:
    current: list[Any] = [data]
    for part in path.split("."):
        nxt: list[Any] = []
        for node in current:
            if not isinstance(node, dict) or part not in node:
                continue
            value = node[part]
            if value is None:
                continue
            if isinstance(value, list):
                nxt.extend(item for item in value if item is not None)
            else:
                nxt.append(value)
        current = nxt
    return [item for item in current if isinstance(item, dict)]
```

In `graphql.py` replace `_flatten` with:

```python
from chreisplus.adapters.flatten import flatten_records
```

and `return flatten_records(data, path)`. Delete `_flatten`.

Replace `core/src/chreisplus/adapters/rest.py` with:

```python
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import get_payload, read_payload
from chreisplus.adapters.flatten import flatten_records
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    raw = read_payload(source, fixtures_dir, http)
    payload = json.loads(raw)
    if source.records_path:
        return _records_from_object(payload, source.records_path)
    if not isinstance(payload, list):
        raise TypeError("REST payload must be a JSON array")
    return [item for item in payload if isinstance(item, dict)]


def _records_from_object(payload: Any, records_path: str) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        raise TypeError("REST payload must be a JSON object")
    if payload.get("error") is True:
        raise ValueError("REST payload error")
    meta = payload.get("meta")
    if isinstance(meta, dict) and meta.get("error") is True:
        raise ValueError("REST payload error")
    rows = flatten_records(payload, records_path)
    if (
        isinstance(meta, dict)
        and isinstance(meta.get("total"), int)
        and meta["total"] > len(rows)
    ):
        raise ValueError("REST payload is truncated (meta.total)")
    return rows
```

Keep `get_payload` imported even if unused until Task 3 (or omit until Task 3 — omit it here).

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py core/tests/adapters/test_graphql.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/flatten.py \
  core/src/chreisplus/adapters/graphql.py \
  core/src/chreisplus/adapters/rest.py \
  core/fixtures/stadt-zuerich-search.json \
  core/tests/adapters/test_rest.py
git commit -m "$(cat <<'EOF'
feat: read REST JSON objects along records_path.

EOF
)"
```

---

### Task 3: Query params, zeitraum, and runner `now`

**Files:**
- Modify: `core/src/chreisplus/adapters/rest.py`
- Modify: `core/src/chreisplus/adapters/registry.py`
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/tests/adapters/test_rest.py`

**Interfaces:**
- Consumes: `Source.params`, `Source.zeitraum`, `fetch(..., now=)`
- Produces: HTTPS GET `url + '?' + urlencode(query)`; `file:` still has no query string; `q_date`/`q_dateend` from `now` in Europe/Zurich; `registry.fetch_batch` and `_fetch_with_timeout` pass `now`

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/adapters/test_rest.py`:

```python
from datetime import datetime
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

from chreisplus.adapters.registry import fetch_batch


def test_zeitraum_appends_query_on_https(monkeypatch):
    captured: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        captured.append(url)
        return json.dumps({"results": [], "meta": {"total": 0}}).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de", "limit": "1000", "q": ""},
        zeitraum={
            "von": "heute",
            "bis": "P3M",
            "param_von": "q_date",
            "param_bis": "q_dateend",
            "format": "%d.%m.%Y",
        },
    )
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    rest_fetch(src, FIXTURES, now=now)
    parsed = urlparse(captured[0])
    assert parsed.scheme == "https"
    query = parse_qs(parsed.query, keep_blank_values=True)
    assert query["q_date"] == ["23.09.2026"]
    assert query["q_dateend"] == ["23.12.2026"]
    assert query["lang"] == ["de"]
    assert query["q"] == [""]


def test_file_url_does_not_append_query():
    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
        params={"limit": "1000"},
        zeitraum={
            "von": "heute",
            "bis": "P3M",
            "param_von": "q_date",
            "param_bis": "q_dateend",
            "format": "%d.%m.%Y",
        },
    )
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    rows = rest_fetch(src, FIXTURES, now=now)
    assert rows[0]["heading"] == "Alpha"


def test_registry_passes_now_to_rest(monkeypatch):
    seen: dict[str, object] = {}

    def fake_fetch(source, fixtures_dir, http=None, now=None):
        seen["now"] = now
        return []

    monkeypatch.setattr("chreisplus.adapters.rest.fetch", fake_fetch)
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    fetch_batch(_source(records_path="results"), FIXTURES, now=now)
    assert seen["now"] is now
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py::test_zeitraum_appends_query_on_https core/tests/adapters/test_rest.py::test_registry_passes_now_to_rest -v`

Expected: FAIL (no query string / `fetch_batch()` unexpected keyword `now`)

- [ ] **Step 3: Implement query building and `now` plumbing**

Add to `rest.py`:

```python
import calendar
from datetime import date
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

_ZURICH = ZoneInfo("Europe/Zurich")


def _add_months(day: date, months: int) -> date:
    month_index = day.month - 1 + months
    year = day.year + month_index // 12
    month = month_index % 12 + 1
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(day.day, last))


def _zeitraum_params(zeitraum: dict, now: datetime | None) -> dict[str, str]:
    if zeitraum.get("von") != "heute" or zeitraum.get("bis") != "P3M":
        raise ValueError("REST zeitraum supports only von=heute and bis=P3M")
    instant = now if now is not None else datetime.now(_ZURICH)
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=_ZURICH)
    else:
        instant = instant.astimezone(_ZURICH)
    start = instant.date()
    end = _add_months(start, 3)
    fmt = str(zeitraum["format"])
    return {
        str(zeitraum["param_von"]): start.strftime(fmt),
        str(zeitraum["param_bis"]): end.strftime(fmt),
    }


def _query_map(source: Source, now: datetime | None) -> dict[str, str]:
    query = dict(source.params or {})
    if source.zeitraum is not None:
        query.update(_zeitraum_params(source.zeitraum, now))
    return query


def _load_url(
    source: Source,
    query: dict[str, str],
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> bytes:
    if source.url.startswith("file:"):
        return get_payload(source.url, fixtures_dir, http)
    if query:
        return get_payload(f"{source.url}?{urlencode(query)}", fixtures_dir, http)
    return get_payload(source.url, fixtures_dir, http)
```

Change `fetch` to load via `_load_url(source, _query_map(source, now), ...)` instead of `read_payload` when `params` or `zeitraum` is set **or** always use `_load_url` (empty query → `get_payload(source.url)` which equals `read_payload`). Always use `_load_url`.

In `registry.py`:

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    return fetch_batch(source, fixtures_dir, http, now=now).records


def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: dict | None = None,
    now: datetime | None = None,
) -> AdapterBatch:
    if source.adapter == "crawl":
        return crawl.fetch_batch(source, fixtures_dir, http, follow_prior=follow_prior)
    if source.adapter == "geojson":
        return geojson.fetch_batch(source, fixtures_dir, http)
    if source.adapter == "rest":
        return AdapterBatch(records=rest.fetch(source, fixtures_dir, http, now=now))
    try:
        fn = ADAPTERS[source.adapter]
    except KeyError as exc:
        raise ValueError(f"unknown adapter {source.adapter}") from exc
    return AdapterBatch(records=fn(source, fixtures_dir, http))
```

Add `from datetime import datetime` in `registry.py`.

In `runner.py` change `_fetch_with_timeout` to take `now: datetime` and pass `now=now` into `fetch_batch`. At the existing call `batch = _fetch_with_timeout(source, fixtures_dir, http, follow_prior)` add `now`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py core/tests/adapters/test_graphql.py core/tests/test_runner.py -v`

Expected: PASS (`test_runner` still constructs fetch without `now` via default)

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/rest.py \
  core/src/chreisplus/adapters/registry.py \
  core/src/chreisplus/runner.py \
  core/tests/adapters/test_rest.py
git commit -m "$(cat <<'EOF'
feat: stamp REST GETs with params and a 3-month zeitraum.

EOF
)"
```

---

### Task 4: Variants, inject, and merge

**Files:**
- Modify: `core/src/chreisplus/adapters/rest.py`
- Modify: `core/tests/adapters/test_rest.py`

**Interfaces:**
- Consumes: `Source.variants`, `Source.merge`, `Source.public_url`, `_query_map`, `_records_from_object`
- Produces: merged `list[dict]` with `path`, `rubrik: list[str]`, `occurrences: list[dict]`, absolute `href`/`image`

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/adapters/test_rest.py`:

```python
def test_variants_merge_by_path_union_rubrik_and_occurrences(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "eventLocation": "(weitere Daten vorhanden) Sackzelg 27, 8047 Zürich",
                    "image": "/content/dam/a.jpg",
                },
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=2",
                    "eventDateStart": "2026-09-30T15:00:00",
                    "eventDateEnd": "2026-09-30T16:00:00",
                    "eventLocation": "(weitere Daten vorhanden) Sackzelg 27, 8047 Zürich",
                    "image": "/content/dam/a.jpg",
                },
                {
                    "heading": "Once",
                    "href": "/de/once.html",
                    "eventDateStart": "2026-09-25T10:00:00",
                    "eventLocation": "(weitere Daten vorhanden)",
                },
            ],
            "meta": {"total": 3},
        },
        "events:category/ausstellung": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "image": "/content/dam/a.jpg",
                }
            ],
            "meta": {"total": 1},
        },
        "events:category/kunst": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "image": "/content/dam/a.jpg",
                }
            ],
            "meta": {"total": 1},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        category = parse_qs(parsed.query).get("q_category", [""])[0]
        return json.dumps(payloads[category]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de"},
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_category": "events:category/ausstellung"},
                "inject": {"rubrik": "Ausstellung"},
            },
            {
                "params": {"q_category": "events:category/kunst"},
                "inject": {"rubrik": "Kunst"},
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {
                "start": "eventDateStart",
                "ende": "eventDateEnd",
            },
            "strip_prefixes": {
                "eventLocation": "(weitere Daten vorhanden)",
            },
        },
    )
    rows = rest_fetch(src, FIXTURES)
    by_path = {row["path"]: row for row in rows}
    assert set(by_path) == {"/de/serie.html", "/de/once.html"}
    serie = by_path["/de/serie.html"]
    assert serie["rubrik"] == ["Ausstellung", "Kunst"]
    assert [item["start"] for item in serie["occurrences"]] == [
        "2026-09-23T15:00:00",
        "2026-09-30T15:00:00",
    ]
    assert serie["href"] == "https://www.example.org/de/serie.html?calentry=1"
    assert serie["image"] == "https://www.example.org/content/dam/a.jpg"
    assert serie["eventLocation"] == "Sackzelg 27, 8047 Zürich"
    once = by_path["/de/once.html"]
    assert "rubrik" not in once
    assert "eventLocation" not in once
    assert len(once["occurrences"]) == 1
```

`urljoin` of `https://www.example.org/kalender.html` + `/de/serie.html?calentry=1` yields `https://www.example.org/de/serie.html?calentry=1` (path from the first unfiltered row, query kept on `href` because only the **merge key** strips the query). That is correct.

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py::test_variants_merge_by_path_union_rubrik_and_occurrences -v`

Expected: FAIL (single request / no `path`)

- [ ] **Step 3: Implement variants and merge**

In `rest.py`:

```python
from urllib.parse import urlencode, urljoin, urlparse

from chreisplus.transform.mapping import get_by_dotted_path


def _inject(row: dict[str, Any], inject: dict[str, str]) -> dict[str, Any]:
    out = dict(row)
    for key, value in inject.items():
        existing = out.get(key)
        if isinstance(existing, str) and existing.strip():
            continue
        out[key] = value
    return out


def _absolute(value: str, public_url: str | None) -> str:
    if value.startswith(("http://", "https://", "file:")):
        return value
    if not public_url:
        raise ValueError("REST merge needs public_url to resolve relative URLs")
    return urljoin(public_url, value)


def _strip_prefix(value: str, prefix: str) -> str | None:
    text = value.lstrip()
    if text.startswith(prefix):
        text = text[len(prefix) :].strip()
    else:
        text = value.strip()
    return text or None


def _merge_rows(
    rows: list[dict[str, Any]],
    merge: dict,
    public_url: str | None,
) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        raw_key = get_by_dotted_path(row, merge["key"])
        if raw_key is None or not str(raw_key).strip():
            continue
        key = str(raw_key)
        if merge.get("strip_query"):
            key = urlparse(key).path
        if not key:
            continue
        groups.setdefault(key, []).append(row)

    occ_cfg = merge["occurrences"]
    merged: list[dict[str, Any]] = []
    for path, group in groups.items():

        def start_of(item: dict[str, Any]) -> str:
            value = get_by_dotted_path(item, occ_cfg["start"])
            return "" if value is None else str(value)

        ordered = sorted(group, key=start_of)
        base = dict(ordered[0])
        occurrences: list[dict[str, Any]] = []
        seen: set[tuple[str, str | None]] = set()
        for row in ordered:
            start = get_by_dotted_path(row, occ_cfg["start"])
            if start is None or not str(start).strip():
                continue
            ende_raw = get_by_dotted_path(row, occ_cfg["ende"])
            ende = None if ende_raw is None or ende_raw == "" else str(ende_raw)
            pair = (str(start), ende)
            if pair in seen:
                continue
            seen.add(pair)
            occurrences.append({"start": pair[0], "ende": pair[1]})
        occurrences.sort(key=lambda item: item["start"])
        rubrik: list[str] = []
        for row in group:
            label = row.get("rubrik")
            labels = [label] if isinstance(label, str) else label or []
            for item in labels:
                if isinstance(item, str) and item.strip() and item not in rubrik:
                    rubrik.append(item)
        if rubrik:
            base["rubrik"] = rubrik
        else:
            base.pop("rubrik", None)
        base["occurrences"] = occurrences
        base["path"] = path
        for field in ("href", "image"):
            value = base.get(field)
            if isinstance(value, str) and value:
                base[field] = _absolute(value, public_url)
        for field, prefix in (merge.get("strip_prefixes") or {}).items():
            value = base.get(field)
            if not isinstance(value, str):
                continue
            stripped = _strip_prefix(value, prefix)
            if stripped is None:
                base.pop(field, None)
            else:
                base[field] = stripped
        merged.append(base)
    return merged
```

Rewrite `fetch` body:

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    variants = source.variants or ({"params": {}, "inject": {}},)
    shared = _query_map(source, now)
    rows: list[dict[str, Any]] = []
    for variant in variants:
        query = dict(shared)
        query.update(variant.get("params") or {})
        payload = json.loads(_load_url(source, query, fixtures_dir, http))
        if source.records_path:
            chunk = _records_from_object(payload, source.records_path)
        else:
            if not isinstance(payload, list):
                raise TypeError("REST payload must be a JSON array")
            chunk = [item for item in payload if isinstance(item, dict)]
        inject = variant.get("inject") or {}
        rows.extend(_inject(item, inject) for item in chunk)
    if source.merge is None:
        return rows
    return _merge_rows(rows, source.merge, source.public_url)
```

When `variants` is empty, the dummy one-element tuple keeps array REST on a single GET. `file:` with empty query still loads `source.url`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/adapters/test_rest.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/rest.py core/tests/adapters/test_rest.py
git commit -m "$(cat <<'EOF'
feat: merge REST search variants by event path.

EOF
)"
```

---

### Task 5: `apply_occurrences` and pipeline

**Files:**
- Modify: `core/src/chreisplus/transform/termine.py`
- Modify: `core/tests/transform/test_termine.py`
- Modify: `core/src/chreisplus/transform/pipeline.py`
- Modify: `core/tests/transform/test_pipeline.py`

**Interfaces:**
- Consumes: `TerminResult`, `_as_zurich`, `_parse_fallback`, `_WEEKDAYS`
- Produces: `apply_occurrences(occurrences: list[dict] | None) -> TerminResult`; pipeline uses it when `"occurrences" in raw`, before GZ `apply_termine`

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/transform/test_termine.py`:

```python
from chreisplus.transform.termine import apply_occurrences


def test_one_occurrence_sets_zurich_offset():
    result = apply_occurrences(
        [
            {
                "start": "2026-09-23T15:00:00",
                "ende": "2026-09-23T16:00:00",
            }
        ]
    )
    assert result.start == "2026-09-23T15:00:00+02:00"
    assert result.ende == "2026-09-23T16:00:00+02:00"
    assert result.wiederholung is None


def test_same_weekday_clock_compact_wiederholung():
    result = apply_occurrences(
        [
            {
                "start": "2026-09-23T15:00:00",
                "ende": "2026-09-23T16:00:00",
            },
            {
                "start": "2026-09-30T15:00:00",
                "ende": "2026-09-30T16:00:00",
            },
        ]
    )
    assert result.start is None
    assert result.ende is None
    assert result.wiederholung == "mittwochs 15:00–16:00 · 2 Termine"


def test_mixed_occurrences_summary():
    result = apply_occurrences(
        [
            {"start": "2026-09-23T15:00:00", "ende": "2026-09-23T16:00:00"},
            {"start": "2026-09-24T10:00:00", "ende": None},
        ]
    )
    assert result.start is None
    assert result.wiederholung == "mehrere Termine (2) · 23.09.2026–24.09.2026"


def test_empty_occurrences_raises():
    with pytest.raises(TerminError, match="no usable dates"):
        apply_occurrences([])
```

In `core/tests/transform/test_pipeline.py` add a test that `occurrences` wins over `karte_datum` and writes `wiederholung`. Copy `_geo_source` pattern for an Aktivität source with `defaults.kategorien: ["treffen"]`, `mapping titels`, `external_id_path: path`, instance `INSTANCE` (`beispiel-stadt` uses `meet` — use `defaults: {"kategorien": ["meet"]}` like other pipeline tests):

```python
def test_occurrences_set_wiederholung(tmp_path: Path):
    source = Source(
        id="cal",
        name="Cal",
        organisation={"name": "Org"},
        adapter="rest",
        url="file:x.json",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="path",
        mapping={"titel": "heading", "weblokalisierung": "href"},
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "path": "/de/serie.html",
        "heading": "Serie",
        "href": "https://example.org/de/serie.html",
        "karte_datum": "01.01.2020",
        "occurrences": [
            {"start": "2026-09-23T15:00:00", "ende": "2026-09-23T16:00:00"},
            {"start": "2026-09-30T15:00:00", "ende": "2026-09-30T16:00:00"},
        ],
    }
    outcome = transform_record(raw, source, INSTANCE, now_iso=NOW)
    assert isinstance(outcome, TransformOutcome)
    assert outcome.document["start"] is None
    assert outcome.document["wiederholung"] == "mittwochs 15:00–16:00 · 2 Termine"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/transform/test_termine.py::test_one_occurrence_sets_zurich_offset core/tests/transform/test_pipeline.py::test_occurrences_set_wiederholung -v`

Expected: FAIL (`apply_occurrences` not defined)

- [ ] **Step 3: Implement**

Append to `termine.py` (do not change `apply_termine`):

```python
_DAY_NAMES = tuple(_WEEKDAYS.values())


def apply_occurrences(occurrences: list[dict] | None) -> TerminResult:
    parsed: list[tuple[datetime, datetime | None]] = []
    seen: set[tuple[str, str | None]] = set()
    for item in occurrences or []:
        if not isinstance(item, dict):
            continue
        start_raw = item.get("start")
        if start_raw is None or not str(start_raw).strip():
            continue
        start = _parse_fallback(str(start_raw))
        if start is None:
            continue
        ende_raw = item.get("ende")
        ende = (
            _parse_fallback(str(ende_raw))
            if ende_raw is not None and str(ende_raw).strip()
            else None
        )
        key = (
            start.isoformat(timespec="seconds"),
            None if ende is None else ende.isoformat(timespec="seconds"),
        )
        if key in seen:
            continue
        seen.add(key)
        parsed.append((start, ende))
    parsed.sort(key=lambda pair: pair[0])
    if not parsed:
        raise TerminError("no usable dates")
    if len(parsed) == 1:
        start, ende = parsed[0]
        return TerminResult(
            start=start.isoformat(timespec="seconds"),
            ende=None if ende is None else ende.isoformat(timespec="seconds"),
            wiederholung=None,
        )
    first_start, first_ende = parsed[0]

    def clock(value: datetime) -> tuple[int, int]:
        return (value.hour, value.minute)

    same = all(
        occ[0].weekday() == first_start.weekday()
        and clock(occ[0]) == clock(first_start)
        and (
            (occ[1] is None and first_ende is None)
            or (
                occ[1] is not None
                and first_ende is not None
                and clock(occ[1]) == clock(first_ende)
            )
        )
        for occ in parsed
    )
    if same:
        time_range = first_start.strftime("%H:%M")
        if first_ende is not None:
            time_range += f"–{first_ende.strftime('%H:%M')}"
        summary = (
            f"{_DAY_NAMES[first_start.weekday()]} {time_range} · {len(parsed)} Termine"
        )
    else:
        last = parsed[-1][0]
        summary = (
            f"mehrere Termine ({len(parsed)}) · "
            f"{first_start:%d.%m.%Y}–{last:%d.%m.%Y}"
        )
    return TerminResult(start=None, ende=None, wiederholung=summary)
```

In `pipeline.py` import `apply_occurrences`. Replace the termine `if` with:

```python
    if "occurrences" in raw:
        try:
            termine = apply_occurrences(raw.get("occurrences"))
        except TerminError as exc:
            return TransformError(
                external_id=external_id,
                fields=["start", "wiederholung"],
                message=str(exc),
            )
        doc["start"] = termine.start
        doc["ende"] = termine.ende
        doc["wiederholung"] = termine.wiederholung
    elif any(
        key in raw for key in ("termine_html", "nextdate2", "nextdate", "karte_datum")
    ):
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_termine.py core/tests/transform/test_pipeline.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/termine.py \
  core/src/chreisplus/transform/pipeline.py \
  core/tests/transform/test_termine.py \
  core/tests/transform/test_pipeline.py
git commit -m "$(cat <<'EOF'
feat: collapse REST occurrence lists into start or wiederholung.

EOF
)"
```

---

### Task 6: Zürich YAML + load test

**Files:**
- Create: `instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml`
- Create: `core/tests/test_zuerich_veranstaltungen_quellen_load.py`

**Interfaces:**
- Consumes: Task 1 loader fields; spec §6 YAML
- Produces: loadable Quelle `stadt-zuerich-veranstaltungen` with 16 variants, `zeitraum.bis == "P3M"`, `http_images`, `geo.required is False`

- [ ] **Step 1: Write the failing test**

Create `core/tests/test_zuerich_veranstaltungen_quellen_load.py`:

```python
from pathlib import Path

from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import HttpImagesMediaConfig

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_veranstaltungen_quelle_load():
    source = load_quelle_file(
        INSTANCE / "quellen" / "stadt-zuerich-veranstaltungen.yml"
    )
    assert source.id == "stadt-zuerich-veranstaltungen"
    assert source.adapter == "rest"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://www.stadt-zuerich.ch/stzh/search"
    assert source.public_url == (
        "https://www.stadt-zuerich.ch/de/aktuell/veranstaltungen.html"
    )
    assert source.frequenz == "taeglich"
    assert source.adapter_timeout_s == 120
    assert source.external_id_path == "path"
    assert source.records_path == "results"
    assert source.zeitraum is not None
    assert source.zeitraum["bis"] == "P3M"
    assert source.zeitraum["von"] == "heute"
    assert len(source.variants) == 16
    assert source.variants[0] == {"params": {}, "inject": {}}
    assert source.variants[1]["inject"]["rubrik"] == "Ausstellung"
    assert source.merge is not None
    assert source.merge["key"] == "href"
    assert source.mapping["titel"] == "heading"
    assert source.mapping["beschreibung"] == "description"
    assert source.mapping["weblokalisierung"] == "href"
    assert source.mapping["adresse"] == "eventLocation"
    assert source.mapping["kategorien"] == "rubrik"
    assert source.kategorien_mapping["Kulinarik"] == ["essen"]
    assert source.kategorien_mapping["Sport"] == ["spielen"]
    assert source.kategorien_mapping["Kunst"] == ["machen"]
    assert source.defaults == {"kategorien": ["treffen"]}
    assert isinstance(source.media, HttpImagesMediaConfig)
    assert source.media.url_path == "image"
    assert source.geo is not None
    assert source.geo.required is False
    assert source.lizenz == "urheberrecht-vorbehalten"
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.aktiv is True
    assert source.organisation["name"] == "Stadt Zürich"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/test_zuerich_veranstaltungen_quellen_load.py -v`

Expected: FAIL (`FileNotFoundError`)

- [ ] **Step 3: Write the YAML**

Create `instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml` with the exact document from spec §6 (id `stadt-zuerich-veranstaltungen` through `aktiv: true`), including all 16 `variants` and the full `kategorien_mapping`. Copy from `docs/superpowers/specs/2026-09-23-stadt-zuerich-veranstaltungen-design.md` §6 — do not omit a Rubrik.

- [ ] **Step 4: Run test to verify it passes**

Run: `uv run --project core pytest core/tests/test_zuerich_veranstaltungen_quellen_load.py core/tests/register/test_loader.py -v`

Expected: PASS (`validate_quelle` on the live file happens inside `load_quelle_file`)

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/stadt-zuerich-veranstaltungen.yml \
  core/tests/test_zuerich_veranstaltungen_quellen_load.py
git commit -m "$(cat <<'EOF'
feat: register the Stadt Zürich calendar Quelle.

EOF
)"
```

---

### Task 7: Offline e2e (merge, categories, image, idempotent)

**Files:**
- Create: `core/fixtures/stadt-zuerich-veranstaltungen.json`
- Create: `core/tests/test_e2e_zuerich_veranstaltungen.py`

**Interfaces:**
- Consumes: live YAML; `run(..., now=NOW)`; `http_images` via `file:gz-oerlikon/angebote/yoga.jpg`
- Produces: two Aktivitäten; series has `wiederholung` and `lernen`; once has `start` and `treffen` plus `/bilder/`; second `--force` empty diff

- [ ] **Step 1: Write fixture and failing test**

Create `core/fixtures/stadt-zuerich-veranstaltungen.json`:

```json
{
  "results": [
    {
      "heading": "Serie Alpha",
      "description": "Zwei Termine.",
      "href": "/de/aktuell/serie-alpha.html?calentry=1",
      "eventDateStart": "2026-09-23T15:00:00",
      "eventDateEnd": "2026-09-23T16:00:00",
      "eventLocation": "(weitere Daten vorhanden)",
      "rubrik": "Ausstellung"
    },
    {
      "heading": "Serie Alpha",
      "description": "Zwei Termine.",
      "href": "/de/aktuell/serie-alpha.html?calentry=2",
      "eventDateStart": "2026-09-24T15:00:00",
      "eventDateEnd": "2026-09-24T16:00:00",
      "eventLocation": "(weitere Daten vorhanden)",
      "rubrik": "Ausstellung"
    },
    {
      "heading": "Once Beta",
      "description": "Ein Termin.",
      "href": "/de/aktuell/once-beta.html",
      "image": "file:gz-oerlikon/angebote/yoga.jpg",
      "eventDateStart": "2026-09-25T10:00:00",
      "eventDateEnd": "2026-09-25T11:00:00",
      "eventLocation": "(weitere Daten vorhanden)"
    }
  ],
  "meta": { "total": 3 },
  "error": false
}
```

Only Once Beta has `image` (`file:` into existing GZ JPEG). Serie has none, so CI never GETs `content/dam`.

Create `core/tests/test_e2e_zuerich_veranstaltungen.py`:

```python
import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

from chreisplus.runner import run
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.validate import validate_entity, validate_quelle

CORE = Path(__file__).resolve().parents[1]
REPO = CORE.parent
FIXTURES = CORE / "fixtures"
QUELLE = REPO / "instance-zuerich" / "quellen" / "stadt-zuerich-veranstaltungen.yml"
QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
NOW = datetime(2026, 9, 23, 12, 0, tzinfo=timezone(timedelta(hours=2)))

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
}


def offline_quelle() -> str:
    raw = yaml.safe_load(QUELLE.read_text(encoding="utf-8"))
    raw["url"] = "file:stadt-zuerich-veranstaltungen.json"
    del raw["variants"]
    del raw["params"]
    del raw["zeitraum"]
    return yaml.safe_dump(raw, allow_unicode=True, sort_keys=False)


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(REPO / "instance-zuerich" / "kategorien.yml", instance)
    shutil.copy2(QUARTIERE, instance / "geo" / "quartiere.geojson")
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "stadt-zuerich-veranstaltungen.yml").write_text(
        offline_quelle(), encoding="utf-8"
    )
    return instance, fixtures


def tree_bytes(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def load_docs(instance: Path) -> dict[str, dict]:
    folder = instance / "data" / "aktivitaeten" / "stadt-zuerich-veranstaltungen"
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def test_offline_veranstaltungen_writes_valid_activities_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    src = next(
        item
        for item in report["sources"]
        if item["id"] == "stadt-zuerich-veranstaltungen"
    )
    assert src["status"] == "ok", src
    docs = load_docs(instance)
    assert set(docs) == {
        "stadt-zuerich-veranstaltungen:/de/aktuell/serie-alpha.html",
        "stadt-zuerich-veranstaltungen:/de/aktuell/once-beta.html",
    }

    serie = docs["stadt-zuerich-veranstaltungen:/de/aktuell/serie-alpha.html"]
    assert serie["titel"] == {"de": "Serie Alpha"}
    assert serie["start"] is None
    assert serie["wiederholung"] == "mehrere Termine (2) · 23.09.2026–24.09.2026"
    assert serie["kategorien"] == ["lernen"]
    assert serie["weblokalisierung"].startswith("https://www.stadt-zuerich.ch/")
    assert serie["adresse"] is None

    once = docs["stadt-zuerich-veranstaltungen:/de/aktuell/once-beta.html"]
    assert once["titel"] == {"de": "Once Beta"}
    assert once["start"] == "2026-09-25T10:00:00+02:00"
    assert once["ende"] == "2026-09-25T11:00:00+02:00"
    assert once["wiederholung"] is None
    assert once["kategorien"] == ["treffen"]
    bilder = once["bilder"]
    assert bilder
    assert bilder[0]["bild_url"].startswith("/bilder/stadt-zuerich-veranstaltungen/")

    allowed = load_kategorien(instance)
    data = instance / "data"
    for path in data.rglob("*.json"):
        folder = path.relative_to(data).parts[0]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, FOLDER_TO_ENTITAET[folder], allowed) == [], path
    raw = yaml.safe_load(
        (instance / "quellen" / "stadt-zuerich-veranstaltungen.yml").read_text(
            encoding="utf-8"
        )
    )
    assert validate_quelle(raw) == []

    before = tree_bytes(data)
    second_code, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(days=1),
    )
    assert second_code == 0, second_report
    assert tree_bytes(data) == before
```

Serie uses Wednesday + Thursday same clock → mixed summary, not `mittwochs`.

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/test_e2e_zuerich_veranstaltungen.py -v`

Expected: FAIL until fixture + wiring exist (or FAIL on assertions if YAML already loads)

- [ ] **Step 3: Confirm no extra product code**

If the test fails on `http_images` skipping `file:`, stop and fix `url_path` resolution only in the YAML/fixture — do not change `core/web/`. `file:` is already in `http_images` `_JOINABLE`.

If `file:` images are skipped, inspect `http_images` `_JOINABLE` — `file:` is already allowed; do not change `core/web/`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_e2e_zuerich_veranstaltungen.py core/tests/test_e2e_beispiel_stadt.py core/tests/adapters/test_rest.py core/tests/test_zuerich_veranstaltungen_quellen_load.py core/tests/transform/test_termine.py core/tests/register/test_loader.py -v`

Expected: PASS. `beispiel-stadt` REST array e2e unchanged.

- [ ] **Step 5: Commit**

```bash
git add core/fixtures/stadt-zuerich-veranstaltungen.json \
  core/tests/test_e2e_zuerich_veranstaltungen.py
git commit -m "$(cat <<'EOF'
test: import Stadt Zürich calendar fixtures offline.

EOF
)"
```

---

## Self-review

**Spec coverage**

| Spec | Task |
|------|------|
| REST object + `records_path` | 2 |
| `params` / `zeitraum` / `now` | 1, 3 |
| 16 variants + merge + prefix + urljoin | 4, 6 |
| `apply_occurrences` + ICS display text | 5 |
| YAML §6 + kategorien_mapping + `http_images` + geo | 6 |
| Truncation / error flags | 2 |
| Offline e2e, no live fetch, idempotent `--force` | 7 |
| Array REST unchanged | 2, 7 |
| No Follow, no ninth adapter, no `core/web/` | constraints |

**Placeholder scan:** none. Full YAML is the spec §6 file, not “etc.”.

**Types:** `flatten_records`, `rest.fetch(..., now=None)`, `apply_occurrences`, `Source.params/zeitraum/variants/merge` match across tasks. Merge key strip is path-only; `href` on the record keeps the first row’s query until `urljoin`.
