# Mitwirken GraphQL Aktivitäten Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Öffentliche Mitwirken-Meetings als Zürich-Aktivitäten importieren, über einen generischen `graphql`-Adapter und eine Quellen-YAML mit deutscher GraphQL-Query.

**Architecture:** `http.post_json` sendet `{"query": …}` an die Decidim-API. `adapters/graphql.py` verlangt ein `data`-Objekt, failt bei `pageInfo.hasNextPage: true`, flacht Records entlang `records_path` und gibt `list[dict]` wie `rest.fetch`. Die Mitwirken-YAML trägt Query, Mapping, `lizenz: cc-by-sa` und `defaults.kategorien: [machen]`. CI nutzt ein gekürztes `file:`-Fixture.

**Tech Stack:** Python 3.12, stdlib `json`/`urllib`, bestehendes Mapping (`html_text`), `prepare_source_geo`, pytest, `uv`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-15-mitwirken-graphql-aktivitaeten-design.md`
- Kein Decidim-Name und kein «Mitwirken» unter `core/src/chreisplus/` (Query und Pfade leben in YAML/Fixtures/Tests).
- Kein ICS-Fallback, kein Crawl, keine `rest`-Erweiterung, kein `variables`-Feld.
- Kein `kategorien_mapping`, keine Bilder, keine Treffpunkt-Verknüpfung, keine Geokodierung.
- `core/web/` nicht anfassen.
- Kategorie nur `machen`. Lizenz nur `cc-by-sa`.
- `geo.required: false`. Bounds identisch Open-Data: `47.30–47.45` / `8.44–8.63`.
- CI ohne Netz. Fixture ist gekürzt, kein Live-Mitschnitt.
- Bestehende uncommittete Dateien ausserhalb der Task-Pfade nicht stagen.
- Arbeit auf Branch `feat/mitwirken-graphql`.
- Schlägt `git` mit Xcode-Lizenzfehler fehl: Commit-Steps überspringen, Dateien liegen lassen, Fehler zitieren.

---

## File Map

- Create: `core/src/chreisplus/adapters/graphql.py`
- Create: `instance-zuerich/quellen/stadt-zuerich-mitwirken.yml`
- Create: `core/fixtures/mitwirken-api.json`
- Create: `core/tests/adapters/test_graphql.py`
- Create: `core/tests/test_zuerich_mitwirken_quellen_load.py`
- Create: `core/tests/test_e2e_zuerich_mitwirken.py`
- Modify: `core/src/chreisplus/adapters/http.py` (`post_json`, gemeinsamer POST-Kern)
- Modify: `core/src/chreisplus/adapters/registry.py` (`graphql` in `ADAPTERS`)
- Modify: `core/src/chreisplus/register/models.py` (`query`, `records_path`)
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/schemas/quelle.json`
- Modify: `core/tests/adapters/test_http_post.py`
- Modify: `core/tests/register/test_loader.py`

Nicht anfassen: `core/web/`, `kategorien.yml`, ICS-/Crawl-Adapter, Open-Data-Quellen.

---

### Task 1: Branch bestätigen

**Files:**
- Branch: `feat/mitwirken-graphql` (existiert, Spec-Commit `228c15d` plus dieser Plan)

**Interfaces:**
- Produces: Arbeitsverzeichnis auf `feat/mitwirken-graphql`
- Consumes: Spec

- [ ] **Step 1: Isolation prüfen**

```bash
GIT_DIR=$(cd "$(git rev-parse --git-dir)" 2>/dev/null && pwd -P)
GIT_COMMON=$(cd "$(git rev-parse --git-common-dir)" 2>/dev/null && pwd -P)
BRANCH=$(git branch --show-current)
git rev-parse --show-superproject-working-tree 2>/dev/null || true
echo "GIT_DIR=$GIT_DIR GIT_COMMON=$GIT_COMMON BRANCH=$BRANCH"
```

Expected: Branch `feat/mitwirken-graphql`. `GIT_DIR == GIT_COMMON` im normalen Checkout ist in Ordnung.

- [ ] **Step 2: Optional Worktree**

`.worktrees/` ist gitignored. Branch ist bereits ausgecheckt — `git worktree add` auf denselben Branch schlägt fehl. Entweder hier weiterarbeiten oder:

```bash
git checkout main
git worktree add .worktrees/mitwirken-graphql feat/mitwirken-graphql
cd .worktrees/mitwirken-graphql
```

Weiterarbeiten nur in dem Verzeichnis, das `feat/mitwirken-graphql` zeigt.

- [ ] **Step 3: Commit**

Kein Code in dieser Task. Nichts committen.

---

### Task 2: Register — `graphql` in Schema, Modell, Loader

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: bestehendes `validate_quelle`, `Source`, Crawl-if/else
- Produces: `Source.query: str | None`, `Source.records_path: str | None`; Adapter-Enum enthält `graphql`; GraphQL-YAML ohne `query`/`records_path` ist ungültig; Nicht-GraphQL-YAML mit diesen Feldern ist ungültig

- [ ] **Step 1: Failing tests**

In `core/tests/register/test_loader.py` nach `MIN` ergänzen:

```python
GRAPHQL_MIN = """
id: api
name: API
organisation:
  name: Org
  website: https://example.org
adapter: graphql
url: https://example.org/api
frequenz: taeglich
entitaet: aktivitaet
external_id: id
query: "{ ping }"
records_path: items
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_loads_graphql_query_and_records_path(tmp_path: Path):
    path = tmp_path / "api.yml"
    path.write_text(GRAPHQL_MIN, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "graphql"
    assert source.query == "{ ping }"
    assert source.records_path == "items"


def test_graphql_requires_query_and_records_path():
    raw = yaml.safe_load(GRAPHQL_MIN)
    del raw["query"]
    del raw["records_path"]
    assert validate_quelle(raw)


def test_non_graphql_forbids_query_and_records_path():
    raw = yaml.safe_load(MIN)
    raw["query"] = "{ ping }"
    raw["records_path"] = "items"
    assert validate_quelle(raw)
```

`MIN` ist `adapter: ics` und hat keine GraphQL-Felder. `validate_quelle` gibt bei Fehlern eine nicht-leere Liste.

- [ ] **Step 2: Tests ausführen, Fail erwarten**

Run: `uv run --project core pytest core/tests/register/test_loader.py::test_loads_graphql_query_and_records_path core/tests/register/test_loader.py::test_graphql_requires_query_and_records_path core/tests/register/test_loader.py::test_non_graphql_forbids_query_and_records_path -v`

Expected: FAIL (`graphql` nicht im Enum und/oder `Source` ohne `query`)

- [ ] **Step 3: Schema**

In `core/schemas/quelle.json`:

1. `adapter.enum` um `"graphql"` erweitern.
2. In `properties` ergänzen:

```json
"query": {"type": "string", "minLength": 1},
"records_path": {"type": "string", "minLength": 1}
```

3. Das bestehende Wurzel-`if`/`then`/`else` (Crawl) durch `allOf` ersetzen:

```json
"allOf": [
  {
    "if": {
      "properties": {"adapter": {"const": "crawl"}},
      "required": ["adapter"]
    },
    "then": {
      "required": ["item_selector", "selectors"]
    },
    "else": {
      "properties": {
        "item_selector": false,
        "selectors": false,
        "pagination": false,
        "enrichments": false
      }
    }
  },
  {
    "if": {
      "properties": {"adapter": {"const": "graphql"}},
      "required": ["adapter"]
    },
    "then": {
      "required": ["query", "records_path"]
    },
    "else": {
      "properties": {
        "query": false,
        "records_path": false
      }
    }
  }
]
```

Keine zweiten `if`-Geschwister auf Wurzelebene — die würden sich überschreiben.

- [ ] **Step 4: Modell und Loader**

In `Source` nach `media`:

```python
    query: str | None = None
    records_path: str | None = None
```

In `load_quelle_file` die `Source(`-Konstruktion um

```python
        query=raw.get("query"),
        records_path=raw.get("records_path"),
```

ergänzen.

- [ ] **Step 5: Tests erneut**

Run: `uv run --project core pytest core/tests/register/test_loader.py -v`

Expected: PASS (bestehende Loader-Tests plus die drei neuen)

- [ ] **Step 6: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
Allow graphql sources in the register schema.

GraphQL sources must declare query and records_path; other adapters must not.
EOF
)"
```

---

### Task 3: `http.post_json`

**Files:**
- Modify: `core/src/chreisplus/adapters/http.py`
- Modify: `core/tests/adapters/test_http_post.py`

**Interfaces:**
- Consumes: bestehendes robots/Rate-Limit/Retry von `_http_post`
- Produces: `post_json(url: str, payload: dict, http: HttpConfig | None = None) -> bytes` mit `Content-Type: application/json` und `json.dumps(payload)`-Body

- [ ] **Step 1: Failing test**

In `core/tests/adapters/test_http_post.py`:

```python
import json

from chreisplus.adapters.http import HttpConfig, post, post_json


def test_post_json_sends_json_body_and_user_agent():
    seen: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            seen["body"] = self.rfile.read(length).decode()
            seen["ua"] = self.headers.get("User-Agent")
            seen["ct"] = self.headers.get("Content-Type")
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"data":{"ok":true}}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        cfg = HttpConfig(
            user_agent="chreisplus-test/0.1", rate_limit_seconds=0, max_retries=0
        )
        from urllib.robotparser import RobotFileParser

        rp = RobotFileParser()
        rp.parse("User-agent: *\nAllow: /\n".splitlines())
        cfg.robots_cache[f"127.0.0.1:{port}"] = rp
        body = post_json(
            f"http://127.0.0.1:{port}/api",
            {"query": "{ ping }"},
            cfg,
        )
        assert body == b'{"data":{"ok":true}}'
        assert seen["ua"] == "chreisplus-test/0.1"
        assert seen["ct"] == "application/json"
        assert json.loads(seen["body"]) == {"query": "{ ping }"}
    finally:
        server.shutdown()
```

`test_post_sends_form_body_and_user_agent` bleibt. Import von `post_json` oben in der Datei bündeln, den doppelten `from chreisplus.adapters.http import …` nicht stehen lassen.

- [ ] **Step 2: Test ausführen, Fail erwarten**

Run: `uv run --project core pytest core/tests/adapters/test_http_post.py::test_post_json_sends_json_body_and_user_agent -v`

Expected: FAIL (`cannot import name 'post_json'`)

- [ ] **Step 3: Implementierung**

In `http.py` `import json` ergänzen. `_http_post` auf gemeinsamen Kern ziehen, Form-`post` unverändert nach aussen:

```python
def post_json(url: str, payload: dict, http: HttpConfig | None = None) -> bytes:
    cfg = http if http is not None else HttpConfig()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"unsupported url scheme: {url!r}")
    if not _robots_allowed(cfg, parsed.scheme, parsed.netloc, url):
        raise PermissionError(f"robots.txt disallows {url}")
    body = json.dumps(payload).encode("utf-8")
    return _http_post_bytes(url, body, "application/json", cfg)


def _http_post(url: str, data: dict[str, str], cfg: HttpConfig) -> bytes:
    body = urlencode(data).encode("utf-8")
    return _http_post_bytes(url, body, "application/x-www-form-urlencoded", cfg)


def _http_post_bytes(
    url: str, body: bytes, content_type: str, cfg: HttpConfig
) -> bytes:
    host = urlparse(url).hostname or ""
    last = cfg.last_start.get(host)
    if last is not None:
        wait = cfg.rate_limit_seconds - (cfg.monotonic() - last)
        if wait > 0:
            cfg.sleep(wait)
    cfg.last_start[host] = cfg.monotonic()

    request = Request(
        url,
        data=body,
        headers={
            "User-Agent": cfg.user_agent,
            "Content-Type": content_type,
        },
        method="POST",
    )
    attempts = cfg.max_retries + 1
    for i in range(attempts):
        try:
            with urlopen(request, timeout=cfg.timeout_s) as response:
                return response.read()
        except HTTPError as exc:
            if exc.code != 429 and not (500 <= exc.code <= 599):
                raise
            if i == attempts - 1:
                raise
            wait = cfg.rate_limit_seconds
            retry_after = (
                exc.headers.get("Retry-After") if exc.headers is not None else None
            )
            if retry_after is not None and retry_after.strip().isdigit():
                wait = int(retry_after)
            cfg.sleep(wait)
            cfg.last_start[host] = cfg.monotonic()
    raise RuntimeError("unreachable")
```

Die Retry-Bedingung ist `i == attempts - 1`, nicht eine Variable namens `last` (das ist der Rate-Limit-Timestamp).

- [ ] **Step 4: Tests**

Run: `uv run --project core pytest core/tests/adapters/test_http_post.py core/tests/adapters/test_http.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/http.py core/tests/adapters/test_http_post.py
git commit -m "$(cat <<'EOF'
Add JSON POST helper for GraphQL fetches.

Share robots, retries, and rate limits with form POST while sending application/json.
EOF
)"
```

---

### Task 4: GraphQL-Adapter

**Files:**
- Create: `core/src/chreisplus/adapters/graphql.py`
- Create: `core/tests/adapters/test_graphql.py`
- Modify: `core/src/chreisplus/adapters/registry.py`

**Interfaces:**
- Consumes: `post_json`, `get_payload` (`file:`), `Source.query`, `Source.records_path`
- Produces: `graphql.fetch(source, fixtures_dir, http=None) -> list[dict[str, Any]]`; Registry-Key `"graphql"`

- [ ] **Step 1: Failing tests**

`core/tests/adapters/test_graphql.py`:

```python
import json
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

NESTED = {
    "data": {
        "participatoryProcesses": [
            {
                "components": [
                    None,
                    {
                        "meetings": {
                            "pageInfo": {"hasNextPage": False},
                            "nodes": [
                                {"id": "1", "title": {"translation": "Mitwirkungsstand"}},
                                {"id": "2", "title": {"translation": "Projektschmiede III."}},
                            ],
                        }
                    },
                    {"name": "Pages"},
                ]
            }
        ]
    },
    "errors": [
        {
            "message": "Cannot return null for non-nullable field Coordinates.latitude",
        }
    ],
}


def _source(url: str, records_path: str = "participatoryProcesses.components.meetings.nodes") -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="graphql",
        url=url,
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        query="{ participatoryProcesses { id } }",
        records_path=records_path,
    )


def test_flattens_nested_nodes_and_ignores_graphql_errors(tmp_path: Path):
    (tmp_path / "payload.json").write_text(json.dumps(NESTED), encoding="utf-8")
    rows = fetch(_source("file:payload.json"), tmp_path)
    assert [row["id"] for row in rows] == ["1", "2"]
    assert rows[0]["title"]["translation"] == "Mitwirkungsstand"


def test_missing_data_raises(tmp_path: Path):
    (tmp_path / "payload.json").write_text(
        json.dumps({"errors": [{"message": "boom"}]}), encoding="utf-8"
    )
    with pytest.raises(TypeError, match="GraphQL response data must be an object"):
        fetch(_source("file:payload.json"), tmp_path)


def test_null_data_raises(tmp_path: Path):
    (tmp_path / "payload.json").write_text(
        json.dumps({"data": None}), encoding="utf-8"
    )
    with pytest.raises(TypeError, match="GraphQL response data must be an object"):
        fetch(_source("file:payload.json"), tmp_path)


def test_has_next_page_raises(tmp_path: Path):
    payload = json.loads(json.dumps(NESTED))
    payload["data"]["participatoryProcesses"][0]["components"][1]["meetings"][
        "pageInfo"
    ]["hasNextPage"] = True
    (tmp_path / "payload.json").write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match="hasNextPage"):
        fetch(_source("file:payload.json"), tmp_path)


def test_empty_flatten_returns_empty_list(tmp_path: Path):
    (tmp_path / "payload.json").write_text(
        json.dumps({"data": {"participatoryProcesses": []}}), encoding="utf-8"
    )
    assert fetch(_source("file:payload.json"), tmp_path) == []
```

- [ ] **Step 2: Tests ausführen, Fail erwarten**

Run: `uv run --project core pytest core/tests/adapters/test_graphql.py -v`

Expected: FAIL (`unknown adapter graphql`)

- [ ] **Step 3: Adapter**

`core/src/chreisplus/adapters/graphql.py`:

```python
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig, post_json
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    raw = _load(source, fixtures_dir, http)
    payload = json.loads(raw)
    if not isinstance(payload, dict):
        raise TypeError("GraphQL payload must be a JSON object")
    data = payload.get("data")
    if not isinstance(data, dict):
        raise TypeError("GraphQL response data must be an object")
    if _has_next_page(data):
        raise ValueError("GraphQL connection is truncated (hasNextPage)")
    path = source.records_path or ""
    return _flatten(data, path)


def _load(source: Source, fixtures_dir: Path, http: HttpConfig | None) -> bytes:
    if source.url.startswith("file:"):
        return get_payload(source.url, fixtures_dir, http)
    if source.query is None:
        raise ValueError("graphql source requires query")
    return post_json(source.url, {"query": source.query}, http)


def _has_next_page(node: Any) -> bool:
    if isinstance(node, dict):
        page = node.get("pageInfo")
        if isinstance(page, dict) and page.get("hasNextPage") is True:
            return True
        return any(_has_next_page(value) for value in node.values())
    if isinstance(node, list):
        return any(_has_next_page(item) for item in node)
    return False


def _flatten(data: dict[str, Any], path: str) -> list[dict[str, Any]]:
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

Leerer `records_path`: `path.split(".")` ergibt `[""]`; `"" not in node` überspringt alles → `[]`. Schema verbietet leeren String in YAML; Adapter darf das still als leer behandeln.

In `registry.py`:

```python
from chreisplus.adapters import crawl, geojson, graphql, ics, jsonld, manuell, rest, rss
```

und in `ADAPTERS`:

```python
    "graphql": graphql.fetch,
```

- [ ] **Step 4: Tests**

Run: `uv run --project core pytest core/tests/adapters/test_graphql.py core/tests/adapters/test_stubs.py core/tests/adapters/test_rest.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/graphql.py core/src/chreisplus/adapters/registry.py core/tests/adapters/test_graphql.py
git commit -m "$(cat <<'EOF'
Add a generic GraphQL adapter with nested record flattening.

Ignore GraphQL errors when data is present and fail the source on truncated connections.
EOF
)"
```

---

### Task 5: Mitwirken-Quellen-YAML

**Files:**
- Create: `instance-zuerich/quellen/stadt-zuerich-mitwirken.yml`
- Create: `core/tests/test_zuerich_mitwirken_quellen_load.py`

**Interfaces:**
- Consumes: Register-Schema Task 2, Adapter Task 4 (Loader lädt YAML ohne Fetch)
- Produces: gültige Quelle `stadt-zuerich-mitwirken` mit Query `locale: "de"`, `pageInfo`, `records_path`, `lizenz: cc-by-sa`, `machen`, `geo.required: false`

- [ ] **Step 1: Failing test**

`core/tests/test_zuerich_mitwirken_quellen_load.py`:

```python
from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_mitwirken_quelle_load():
    source = load_quelle_file(
        INSTANCE / "quellen" / "stadt-zuerich-mitwirken.yml"
    )
    assert source.id == "stadt-zuerich-mitwirken"
    assert source.adapter == "graphql"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://mitwirken.stadt-zuerich.ch/api"
    assert source.public_url == "https://mitwirken.stadt-zuerich.ch/meetings"
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "id"
    assert source.lizenz == "cc-by-sa"
    assert source.bildrechte == "keine"
    assert source.aktiv is True
    assert source.organisation["name"] == "Stadt Zürich"
    assert source.organisation["website"] == "https://mitwirken.stadt-zuerich.ch"
    assert source.records_path == (
        "participatoryProcesses.components.meetings.nodes"
    )
    assert source.query is not None
    assert 'translation(locale: "de")' in source.query
    assert "pageInfo" in source.query
    assert "hasNextPage" in source.query
    assert "meetings(first: 100)" in source.query
    assert source.mapping["titel"] == "title.translation"
    assert source.mapping["start"] == "startTime"
    assert source.mapping["ende"] == "endTime"
    assert source.mapping["weblokalisierung"] == "url"
    assert source.mapping["adresse"] == "address"
    assert source.mapping["lat"] == "coordinates.latitude"
    assert source.mapping["lon"] == "coordinates.longitude"
    assert source.mapping["beschreibung"] == {
        "path": "description.translation",
        "transform": "html_text",
    }
    assert source.defaults == {"kategorien": ["machen"]}
    assert source.kategorien_mapping is None
    assert source.geo is not None
    assert source.geo.required is False
    assert source.geo.bounds.min_lat == 47.30
    assert source.geo.bounds.max_lat == 47.45
    assert source.geo.bounds.min_lon == 8.44
    assert source.geo.bounds.max_lon == 8.63
```

- [ ] **Step 2: Test ausführen, Fail erwarten**

Run: `uv run --project core pytest core/tests/test_zuerich_mitwirken_quellen_load.py -v`

Expected: FAIL (Datei fehlt / `ValueError` beim Laden)

- [ ] **Step 3: YAML**

`instance-zuerich/quellen/stadt-zuerich-mitwirken.yml` exakt:

```yaml
id: stadt-zuerich-mitwirken
name: Mitwirken an Zürichs Zukunft
organisation:
  name: Stadt Zürich
  website: https://mitwirken.stadt-zuerich.ch
adapter: graphql
url: https://mitwirken.stadt-zuerich.ch/api
public_url: https://mitwirken.stadt-zuerich.ch/meetings
frequenz: taeglich
entitaet: aktivitaet
external_id: id
query: |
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
records_path: participatoryProcesses.components.meetings.nodes
mapping:
  titel: title.translation
  beschreibung:
    path: description.translation
    transform: html_text
  start: startTime
  ende: endTime
  weblokalisierung: url
  adresse: address
  lat: coordinates.latitude
  lon: coordinates.longitude
defaults:
  kategorien:
    - machen
geo:
  required: false
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
lizenz: cc-by-sa
bildrechte: keine
aktiv: true
```

YAML-Blockskalar: `source.query` enthält die Query mit Newlines. Assertions nutzen Substrings, kein exakter Full-String-Vergleich.

- [ ] **Step 4: Test**

Run: `uv run --project core pytest core/tests/test_zuerich_mitwirken_quellen_load.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/stadt-zuerich-mitwirken.yml core/tests/test_zuerich_mitwirken_quellen_load.py
git commit -m "$(cat <<'EOF'
Add the Mitwirken GraphQL Aktivität source.

Import all public meetings as machen under CC BY-SA with German translations.
EOF
)"
```

---

### Task 6: Fixture und E2E

**Files:**
- Create: `core/fixtures/mitwirken-api.json`
- Create: `core/tests/test_e2e_zuerich_mitwirken.py`

**Interfaces:**
- Consumes: YAML Task 5 (URL wird auf `file:mitwirken-api.json` umgebogen), Adapter Task 4, Pipeline-Geo
- Produces: drei kanonische Aktivitäten (mit Punkt, ohne Geo, `0,0` geleert); zweiter `--force`-Lauf byte-identisch

- [ ] **Step 1: Fixture**

`core/fixtures/mitwirken-api.json`:

```json
{
  "errors": [
    {
      "message": "Cannot return null for non-nullable field Coordinates.latitude"
    }
  ],
  "data": {
    "participatoryProcesses": [
      {
        "components": [
          null,
          {
            "meetings": {
              "pageInfo": { "hasNextPage": false },
              "nodes": [
                {
                  "id": "1169",
                  "title": { "translation": "Mitwirkungsstand" },
                  "description": {
                    "translation": "<p>Rethinking the Zurich-West open space concept!</p><p>Kommt vorbei.</p>"
                  },
                  "startTime": "2026-09-15T12:00:00+02:00",
                  "endTime": "2026-09-16T19:00:00+02:00",
                  "address": "Schiffbauplatz, Zürich, Zürich, Schweiz",
                  "coordinates": { "latitude": 47.3885442, "longitude": 8.5196883 },
                  "url": "https://mitwirken.stadt-zuerich.ch/processes/frk-zhwest/f/382/meetings/1169"
                },
                {
                  "id": "1143",
                  "title": { "translation": "Projekt-Voting" },
                  "description": { "translation": "Online abstimmen." },
                  "startTime": "2026-11-06T00:00:00+01:00",
                  "endTime": "2026-11-22T23:00:00+01:00",
                  "address": null,
                  "coordinates": null,
                  "url": "https://mitwirken.stadt-zuerich.ch/processes/pilotquartier/f/666/meetings/1143"
                },
                {
                  "id": "999",
                  "title": { "translation": "Nullinsel" },
                  "description": { "translation": "" },
                  "startTime": "2026-10-01T10:00:00+02:00",
                  "endTime": "2026-10-01T12:00:00+02:00",
                  "address": "Nirgendwo",
                  "coordinates": { "latitude": 0.0, "longitude": 0.0 },
                  "url": "https://mitwirken.stadt-zuerich.ch/processes/x/f/1/meetings/999"
                }
              ]
            }
          }
        ]
      }
    ]
  }
}
```

- [ ] **Step 2: Failing E2E-Test**

`core/tests/test_e2e_zuerich_mitwirken.py`:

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
QUELLE = REPO / "instance-zuerich" / "quellen" / "stadt-zuerich-mitwirken.yml"
QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
NOW = datetime(2026, 9, 15, 12, 0, tzinfo=timezone(timedelta(hours=2)))

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
}

LIVE_URL = "url: https://mitwirken.stadt-zuerich.ch/api"
FILE_URL = "url: file:mitwirken-api.json"


def offline_quelle() -> str:
    text = QUELLE.read_text(encoding="utf-8")
    assert LIVE_URL in text
    return text.replace(LIVE_URL, FILE_URL, 1)


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(REPO / "instance-zuerich" / "kategorien.yml", instance)
    shutil.copy2(QUARTIERE, instance / "geo" / "quartiere.geojson")
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "stadt-zuerich-mitwirken.yml").write_text(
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
    folder = instance / "data" / "aktivitaeten" / "stadt-zuerich-mitwirken"
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def test_offline_mitwirken_writes_valid_activities_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    src = next(item for item in report["sources"] if item["id"] == "stadt-zuerich-mitwirken")
    assert src["status"] == "ok", src
    docs = load_docs(instance)
    assert set(docs) == {
        "stadt-zuerich-mitwirken:1169",
        "stadt-zuerich-mitwirken:1143",
        "stadt-zuerich-mitwirken:999",
    }

    stand = docs["stadt-zuerich-mitwirken:1169"]
    assert stand["titel"] == {"de": "Mitwirkungsstand"}
    assert stand["beschreibung"] == {
        "de": "Rethinking the Zurich-West open space concept!\nKommt vorbei."
    }
    assert "<p>" not in stand["beschreibung"]["de"]
    assert stand["start"] == "2026-09-15T12:00:00+02:00"
    assert stand["ende"] == "2026-09-16T19:00:00+02:00"
    assert stand["adresse"] == "Schiffbauplatz, Zürich, Zürich, Schweiz"
    assert stand["weblokalisierung"].endswith("/meetings/1169")
    assert stand["kategorien"] == ["machen"]
    assert stand["lizenz"] == "cc-by-sa"
    assert stand["lat"] == 47.3885442
    assert stand["lon"] == 8.5196883

    voting = docs["stadt-zuerich-mitwirken:1143"]
    assert voting["titel"] == {"de": "Projekt-Voting"}
    assert voting["lat"] is None
    assert voting["lon"] is None
    assert voting["weblokalisierung"]

    nullinsel = docs["stadt-zuerich-mitwirken:999"]
    assert nullinsel["lat"] is None
    assert nullinsel["lon"] is None

    allowed = load_kategorien(instance)
    data = instance / "data"
    for path in data.rglob("*.json"):
        folder = path.relative_to(data).parts[0]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, FOLDER_TO_ENTITAET[folder], allowed) == [], path
    raw = yaml.safe_load(
        (instance / "quellen" / "stadt-zuerich-mitwirken.yml").read_text(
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

`html_text` wandelt benachbarte `<p>` in Newlines. Wenn die Assertion zur Beschreibung fehlschlägt, die tatsächliche `html_text`-Ausgabe lesen und die Assertion an den echten String anpassen — nicht `html_text` ändern.

`upsert_key` formatiert `"{source_id}:{raw_id}"`. Wenn der Test andere Keys sieht, die tatsächlichen `external_id`-Werte aus den JSON-Dateien verwenden.

- [ ] **Step 3: Test ausführen, Fail erwarten**

Run: `uv run --project core pytest core/tests/test_e2e_zuerich_mitwirken.py -v`

Expected: FAIL, bis Fixture und Test zusammenlaufen; nach Step 1 oft PASS sobald YAML+Adapter da sind. Wenn er sofort grün ist: Beschreibung und Geo gegen die Spec prüfen, nicht den Test löschen.

- [ ] **Step 4: Fixes nur bei roten Assertions**

Häufig: `beschreibung.de` hat andere Whitespace-Faltung. Dann exakt den von `html_text` gelieferten String erwarten. `external_id`-Präfix nur an `upsert_key` in `core/src/chreisplus/store/identity.py` ausrichten, nicht raten.

- [ ] **Step 5: Tests**

Run: `uv run --project core pytest core/tests/test_e2e_zuerich_mitwirken.py core/tests/test_zuerich_mitwirken_quellen_load.py core/tests/adapters/test_graphql.py core/tests/register/test_loader.py -v`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add core/fixtures/mitwirken-api.json core/tests/test_e2e_zuerich_mitwirken.py
git commit -m "$(cat <<'EOF'
Cover Mitwirken GraphQL import with an offline fixture.

Assert German titles, stripped HTML, optional geo, and idempotent force runs.
EOF
)"
```

---

### Task 7: Spec-Status

**Files:**
- Modify: `docs/superpowers/specs/2026-09-15-mitwirken-graphql-aktivitaeten-design.md` (Statuszeile)

**Interfaces:**
- Consumes: Tasks 2–6 grün
- Produces: Spec-Status `akzeptiert` oder belassen `zur Prüfung`, wenn der Review noch offen ist. Nur die Statuszeile, keinen Spec-Inhalt umschreiben.

- [ ] **Step 1: Status setzen**

Erste Zeilen:

```markdown
**Datum:** 2026-09-15  
**Status:** umgesetzt  
```

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/specs/2026-09-15-mitwirken-graphql-aktivitaeten-design.md
git commit -m "$(cat <<'EOF'
Mark the Mitwirken GraphQL design as implemented.
EOF
)"
```
