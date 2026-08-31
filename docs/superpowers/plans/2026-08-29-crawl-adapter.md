# Crawl Adapter (HTTP + selectors) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `adapter: crawl` as HTTP + CSS selector extraction so a new crawl source is one YAML file plus a saved HTML fixture, proven offline on `beispiel-stadt`.

**Architecture:** Shared live GET moves to `adapters/http.py` (`HttpConfig`, robots, UA, rate limit, retries). `files.read_payload` keeps `file:` and delegates `http(s):`. `crawl.py` loads listing page(s), queries `item_selector`, fills raw dicts from `selectors` (`::attr` allowed), and paginates. Mapping, validation, and writes stay in the existing runner.

**Tech Stack:** Python 3.12, uv, pytest, stdlib `urllib` + `robotparser`, new dependency **selectolax**. No httpx, no Playwright, no LLM.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-29-crawl-adapter-design.md`
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`
- Do not touch `core/web/`
- `core/src/chreisplus/` must contain no Zürich-specific strings and must never import `instance-zuerich/`
- No LLM, Playwright, Firecrawl, byte cache, conditional GET, or per-source Python `fetch` modules
- Do not truncate, summarise, or licence-gate `beschreibung` in `crawl.py` (spec §6.1)
- Do not update the Notion Recon-Prompt (spec §11)
- `adapter: manuell` stays `NotImplementedError`
- Tests: no network except `HTTPServer` on `127.0.0.1`. Do not fetch `gz-zh.ch`
- Commits: do not include `.cursor/`, `node_modules/`, or generated `beispiel-stadt/data/`
- zsh: do not paste `# comments` on the same line as a command
- Run tests from the repo root: `uv run --project core pytest …`

## File map

| Path | Responsibility |
|------|----------------|
| `core/schemas/quelle.json` | Crawl `if`/`then`/`else`; `item_selector`, `selectors`, `pagination` |
| `core/src/chreisplus/register/models.py` | Optional `item_selector`, `selectors`, `pagination` |
| `core/src/chreisplus/register/loader.py` | Copy those three fields |
| `core/src/chreisplus/adapters/http.py` | `HttpConfig`, `load_http_config`, `get` |
| `core/src/chreisplus/adapters/files.py` | `file:` + delegate live GET; `get_payload(url, …)` for pagination |
| `core/src/chreisplus/adapters/registry.py` | Pass `http` through |
| `core/src/chreisplus/adapters/{ics,rss,jsonld,rest,manuell,crawl}.py` | Accept `http=` |
| `core/src/chreisplus/runner.py` | Load `http.yml`, pass `HttpConfig` |
| `core/src/chreisplus/adapters/crawl.py` | Selector extraction + pagination |
| `core/pyproject.toml` / lockfile | `selectolax` |
| `core/fixtures/programm.html` | Frozen listing fixture |
| `core/beispiel-stadt/quellen/programm.yml` | Example crawl source |

---

### Task 1: Register crawl fields and retarget failure sources to `manuell`

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`
- Modify: `core/tests/test_runner.py` (CRAWL_YML → MANUELL_YML)
- Modify: `core/tests/test_e2e_beispiel_stadt.py`
- Modify: `core/tests/test_cli.py`

**Interfaces:**
- Consumes: existing `validate_quelle` / `load_quelle_file`
- Produces: `Source.item_selector: str | None`, `Source.selectors: dict[str, str] | None`, `Source.pagination: dict | None` (all default `None`)

Incomplete `adapter: crawl` YAML becomes a load-time schema error (no `source_failed` alert). Tests that need an adapter **exception** after a successful load must use `manuell`.

- [ ] **Step 1: Write the failing register tests**

In `core/tests/register/test_loader.py` add (keep `MIN` unchanged):

```python
from pathlib import Path

import pytest

from chreisplus.register.loader import load_quelle_file, load_register
from chreisplus.transform.validate import validate_quelle

CRAWL = """
id: prog
name: Prog
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:programm.html
frequenz: woechentlich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: h2
  url: a::attr(href)
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_load_crawl_quelle_copies_selector_fields(tmp_path: Path):
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.adapter == "crawl"
    assert src.item_selector == "article.grid-item"
    assert src.selectors == {"title": "h2", "url": "a::attr(href)"}
    assert src.pagination is None


def test_crawl_without_item_selector_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
    }
    assert validate_quelle(raw)


def test_ics_with_item_selector_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "ics",
        "url": "file:kalender.ics",
        "frequenz": "taeglich",
        "entitaet": "aktivitaet",
        "external_id": "uid",
        "item_selector": "article",
        "mapping": {"titel": "summary"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
    }
    assert validate_quelle(raw)


def test_ics_min_yaml_still_loads(tmp_path: Path):
    p = tmp_path / "gz-test.yml"
    p.write_text(MIN, encoding="utf-8")
    assert load_quelle_file(p).item_selector is None
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/register/test_loader.py::test_load_crawl_quelle_copies_selector_fields tests/register/test_loader.py::test_crawl_without_item_selector_is_invalid tests/register/test_loader.py::test_ics_with_item_selector_is_invalid -v`

Expected: FAIL (`item_selector` additional property / Source has no field)

- [ ] **Step 3: Update `quelle.json`**

Add to `properties` (alongside existing keys):

```json
    "item_selector": {"type": "string", "minLength": 1},
    "selectors": {
      "type": "object",
      "minProperties": 1,
      "additionalProperties": {"type": "string", "minLength": 1}
    },
    "pagination": {
      "type": "object",
      "additionalProperties": false,
      "oneOf": [
        {
          "required": ["rel"],
          "properties": {
            "rel": {"const": "next"}
          }
        },
        {
          "required": ["url_template"],
          "properties": {
            "url_template": {"type": "string", "minLength": 1},
            "start": {"type": "integer", "minimum": 1}
          }
        }
      ]
    }
```

After `properties`, before the closing of the root object:

```json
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
      "pagination": false
    }
  }
```

- [ ] **Step 4: Update `Source` and loader**

`models.py` — add at the end of the dataclass (defaults so existing `Source(...)` calls keep working):

```python
    item_selector: str | None = None
    selectors: dict[str, str] | None = None
    pagination: dict | None = None
```

`loader.py` — pass through:

```python
        item_selector=raw.get("item_selector"),
        selectors=raw.get("selectors"),
        pagination=raw.get("pagination"),
```

- [ ] **Step 5: Retarget adapter-throw fixtures to `manuell`**

In `core/tests/test_runner.py`, `core/tests/test_e2e_beispiel_stadt.py`, and `core/tests/test_cli.py`:

Replace every `CRAWL_YML` block with:

```python
MANUELL_YML = """\
id: crawl-src
name: Crawl
organisation:
  name: Crawl Org
adapter: manuell
url: file:unused.json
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

Rename uses of `CRAWL_YML` to `MANUELL_YML`. Rename:

- `test_crawl_source_failed_with_alert` → `test_manuell_source_failed_with_alert`
- `test_crawl_adapter_keeps_existing_files_and_alerts` → `test_manuell_adapter_keeps_existing_files_and_alerts`

In `test_runner.py` `test_partial_failure_exit_0`, write `manuell.yml` / `MANUELL_YML` (source id can stay `crawl-src`).

In `test_adapter_error_leaves_files_and_skips_source_runs`, replace

```python
write_quelle(instance, "orte.yml", ORTE_YML.replace("adapter: rest", "adapter: crawl"))
```

with `adapter: manuell`.

In `test_cli.py` `test_cli_all_due_failed_exit_1`, write `MANUELL_YML`.

Do **not** change `test_stubs.py` yet (`test_crawl_stub` still expects `NotImplementedError`).

- [ ] **Step 6: Run register tests and the retargeted suite**

Run: `uv run --project core pytest tests/register/test_loader.py tests/test_runner.py tests/test_e2e_beispiel_stadt.py tests/test_cli.py tests/adapters/test_stubs.py -v`

Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py core/tests/test_runner.py core/tests/test_e2e_beispiel_stadt.py core/tests/test_cli.py
git commit -m "$(cat <<'EOF'
Require crawl selector fields in the register and fail tests via manuell.

Incomplete crawl YAML is a schema error; adapter-exception tests can no longer use the crawl stub.
EOF
)"
```

---

### Task 2: Shared HTTP layer

**Files:**
- Create: `core/src/chreisplus/adapters/http.py`
- Create: `core/tests/adapters/test_http.py`
- Modify: `core/src/chreisplus/adapters/files.py`
- Modify: `core/tests/adapters/test_files.py`

**Interfaces:**
- Consumes: nothing from Task 1
- Produces:

```python
@dataclass
class HttpConfig:
    user_agent: str = "chreisplus/0.1"
    timeout_s: float = 30.0
    rate_limit_seconds: float = 1.0
    max_retries: int = 3
    sleep: Callable[[float], None] = time.sleep
    monotonic: Callable[[], float] = time.monotonic
    robots_cache: dict[str, RobotFileParser] = field(default_factory=dict)
    last_start: dict[str, float] = field(default_factory=dict)

def load_http_config(instance_dir: Path) -> HttpConfig: ...
def get(url: str, http: HttpConfig | None = None) -> bytes: ...
```

`files.get_payload(url, fixtures_dir, http=None) -> bytes`  
`files.read_payload(source, fixtures_dir, http=None)` calls `get_payload(source.url, …)`.

Keep `FETCH_TIMEOUT_S = 30` in `files.py` as the default timeout constant (existing import). Live timeout is `http.timeout_s` when `HttpConfig` is passed, else `30`.

- [ ] **Step 1: Write `test_http.py`**

```python
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError
from urllib.robotparser import RobotFileParser

import pytest
import yaml

from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError

import pytest

from chreisplus.adapters.http import HttpConfig, get, load_http_config
from chreisplus.register.models import Source


def _src(url: str) -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="ics",
        url=url,
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )


@contextmanager
def _serve(handler):
    server = HTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        thread.join(timeout=2)


class _BodyHandler(BaseHTTPRequestHandler):
    body = b"ok"
    status = 200
    hits: list[str] = []

    def do_GET(self) -> None:
        type(self).hits.append(self.path)
        self.send_response(self.status)
        self.send_header("Content-Length", str(len(self.body)))
        self.end_headers()
        self.wfile.write(self.body)

    def log_message(self, format: str, *args: object) -> None:
        return


def test_load_http_config_defaults(tmp_path: Path):
    cfg = load_http_config(tmp_path)
    assert cfg.user_agent == "chreisplus/0.1"
    assert cfg.timeout_s == 30
    assert cfg.rate_limit_seconds == 1
    assert cfg.max_retries == 3


def test_load_http_config_reads_yml_and_rejects_unknown(tmp_path: Path):
    (tmp_path / "http.yml").write_text("user_agent: bot/9\ntimeout_s: 5\n", encoding="utf-8")
    cfg = load_http_config(tmp_path)
    assert cfg.user_agent == "bot/9"
    assert cfg.timeout_s == 5
    (tmp_path / "http.yml").write_text("nope: 1\n", encoding="utf-8")
    with pytest.raises(ValueError, match="unknown"):
        load_http_config(tmp_path)


def test_user_agent_header():
    seen: dict[str, str] = {}

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            seen["ua"] = self.headers.get("User-Agent", "")
            super().do_GET()

    with _serve(H) as origin:
        get(f"{origin}/x", HttpConfig(user_agent="bot/9", rate_limit_seconds=0))
    assert seen["ua"] == "bot/9"


def test_robots_disallow_raises():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                body = b"User-agent: *\nDisallow: /secret\n"
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            super().do_GET()

    with _serve(H) as origin:
        with pytest.raises(PermissionError, match="robots"):
            get(f"{origin}/secret", HttpConfig(rate_limit_seconds=0))


def test_robots_404_allows_get():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            super().do_GET()

    with _serve(H) as origin:
        assert get(f"{origin}/ok", HttpConfig(rate_limit_seconds=0)) == b"ok"


def test_rate_limit_sleeps_between_same_host():
    slept: list[float] = []
    clock = {"t": 100.0}

    def mono() -> float:
        return clock["t"]

    def nap(seconds: float) -> None:
        slept.append(seconds)
        clock["t"] += seconds

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            super().do_GET()

    cfg = HttpConfig(rate_limit_seconds=0.5, sleep=nap, monotonic=mono)
    with _serve(H) as origin:
        get(f"{origin}/a", cfg)
        get(f"{origin}/b", cfg)
    assert 0.5 in slept


def test_retry_429_then_ok():
    n = {"i": 0}

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            n["i"] += 1
            if n["i"] == 1:
                self.send_response(429)
                self.send_header("Retry-After", "0")
                self.end_headers()
                return
            super().do_GET()

    with _serve(H) as origin:
        assert get(f"{origin}/x", HttpConfig(rate_limit_seconds=0, sleep=lambda s: None)) == b"ok"
    assert n["i"] == 2


def test_404_not_retried():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            self.send_error(404)

    with _serve(H) as origin:
        with pytest.raises(HTTPError) as exc:
            get(f"{origin}/missing", HttpConfig(rate_limit_seconds=0))
        assert exc.value.code == 404
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_http.py -v`

Expected: FAIL (`chreisplus.adapters.http` not found)

- [ ] **Step 3: Implement `http.py` and wire `files.py`**

`http.py` behaviour (spec §5.3):

- `load_http_config`: missing `http.yml` → defaults; unknown keys → `ValueError`; known keys `user_agent`, `timeout_s`, `rate_limit_seconds`, `max_retries`.
- `get(url, http)`: `http` or `HttpConfig()`.
- Host = `urllib.parse.urlparse(url).hostname`.
- Rate limit: before each live GET (including robots), if `last_start[host]` exists, `sleep(max(0, rate_limit_seconds - (monotonic() - last_start[host])))`; then set `last_start[host] = monotonic()`.
- Robots: `robots_url = f"{scheme}://{netloc}/robots.txt"`. Fetch **without** robots check. HTTP 404 → cache an empty `RobotFileParser` that allows all. Other HTTP errors / timeouts → raise. Parse body; `can_fetch(user_agent, url)` false → `PermissionError`. Cache per netloc on the `HttpConfig` instance.
- Listing GET: `Request(url, headers={"User-Agent": user_agent})`, `urlopen(..., timeout=timeout_s)`.
- Retry: on `HTTPError` with code 429 or 5xx, up to `max_retries` extra attempts. Wait `rate_limit_seconds`, or integer `Retry-After` seconds when that header is a decimal integer. 4xx other than 429: do not retry, re-raise.

`files.py`:

```python
from __future__ import annotations

from pathlib import Path

from chreisplus.adapters.http import HttpConfig, get as http_get
from chreisplus.register.models import Source

FETCH_TIMEOUT_S = 30


def read_payload(
    source: Source, fixtures_dir: Path, http: HttpConfig | None = None
) -> bytes:
    return get_payload(source.url, fixtures_dir, http)


def get_payload(url: str, fixtures_dir: Path, http: HttpConfig | None = None) -> bytes:
    if url.startswith("file:"):
        rel = url.removeprefix("file:")
        return (fixtures_dir / rel).read_bytes()
    if url.startswith(("http://", "https://")):
        return http_get(url, http)
    raise ValueError(f"unsupported url scheme: {url!r}")
```

- [ ] **Step 4: Update existing `test_files.py` HTTP tests**

- `test_https_url_is_fetched`: monkeypatch `chreisplus.adapters.http.urlopen` (not `files.urlopen`). Assert UA `chreisplus/0.1` and timeout `30`.
- `test_http_fetch_times_out`: call `read_payload(..., http=HttpConfig(timeout_s=0.2, rate_limit_seconds=0))`. Do not monkeypatch `files.FETCH_TIMEOUT_S`.
- `test_http_url_returns_response_body` / `test_http_error_status_raises` / `test_ics_adapter_parses_calendar_fetched_over_http`: pass `HttpConfig(rate_limit_seconds=0)` so CI does not sleep 1s per robots+GET. For these, the test server should answer `/robots.txt` with 404 (extend handlers) **or** `get()` must treat connection to a path-only server: add a `/robots.txt` 404 on `_OkHandler` / `_NotFoundHandler` / `_SlowHandler` / `_IcsHandler`.

- [ ] **Step 5: Run HTTP tests**

Run: `uv run --project core pytest tests/adapters/test_http.py tests/adapters/test_files.py tests/adapters/test_ics.py tests/adapters/test_rss.py tests/adapters/test_jsonld.py tests/adapters/test_rest.py -v`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/adapters/http.py core/src/chreisplus/adapters/files.py core/tests/adapters/test_http.py core/tests/adapters/test_files.py
git commit -m "$(cat <<'EOF'
Add a shared HTTP fetch with robots, retries, and rate limits.

Live GETs leave files.py so every adapter can reuse the same policy.
EOF
)"
```

---

### Task 3: Pass `HttpConfig` through the adapter protocol and runner

**Files:**
- Modify: `core/src/chreisplus/adapters/registry.py`
- Modify: `core/src/chreisplus/adapters/ics.py`, `rss.py`, `jsonld.py`, `rest.py`, `crawl.py`, `manuell.py`
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/tests/adapters/test_files.py` (`registry.fetch` ICS-over-HTTP test)

**Interfaces:**
- Consumes: `HttpConfig`, `load_http_config`, `read_payload(..., http=)`
- Produces:

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict]: ...
```

- [ ] **Step 1: Write a failing runner test**

In `core/tests/test_runner.py` add:

```python
def test_http_yml_user_agent_is_used(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    instance = seed_instance(tmp_path / "inst")
    (instance / "http.yml").write_text("user_agent: ua-from-yml\n", encoding="utf-8")
    write_quelle(instance, "orte.yml", ORTE_YML.replace("file:treffpunkte.json", "https://example.org/t.json"))
    seen: dict[str, str] = {}

    def fake_get(url: str, http=None):
        seen["ua"] = http.user_agent if http else ""
        return (FIXTURES / "treffpunkte.json").read_bytes()

    monkeypatch.setattr("chreisplus.adapters.http.get", fake_get)
    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert seen["ua"] == "ua-from-yml"
```

Add `import pytest` if missing.

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest tests/test_runner.py::test_http_yml_user_agent_is_used -v`

Expected: FAIL (`seen` empty or KeyError — runner does not pass `http`)

- [ ] **Step 3: Implement signature + runner**

Every adapter `fetch`:

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
```

Call `read_payload(source, fixtures_dir, http)` in ics/rss/jsonld/rest. `manuell` / crawl stub ignore `http` (still raise).

`registry.py`:

```python
from chreisplus.adapters.http import HttpConfig

ADAPTERS: dict[str, Callable[..., list[dict[str, Any]]]] = { ... }

def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    try:
        fn = ADAPTERS[source.adapter]
    except KeyError as exc:
        raise ValueError(f"unknown adapter {source.adapter}") from exc
    return fn(source, fixtures_dir, http)
```

`runner.py`:

```python
from chreisplus.adapters.http import HttpConfig, load_http_config
```

At the start of `run()`, `http_config = load_http_config(instance_dir)`. Pass `http_config` into `_run_source` and `_fetch_with_timeout`:

```python
def _fetch_with_timeout(
    source: Source, fixtures_dir: Path, http: HttpConfig | None
) -> list[dict]:
    executor = ThreadPoolExecutor(max_workers=1)
    try:
        future = executor.submit(fetch, source, fixtures_dir, http)
        return future.result(timeout=ADAPTER_TIMEOUT_S)
    ...
```

Invalid `http.yml` should fail the run the same way as a broken quelle file: catch in `run()` before the source loop **or** let it raise. Spec: validate in code. Raise `ValueError` from `load_http_config`; catch at the top of `run()` and re-raise (operator sees the error). Do not invent a fake source row.

- [ ] **Step 4: Run tests**

Run: `uv run --project core pytest tests/test_runner.py tests/adapters tests/test_cli.py tests/test_e2e_beispiel_stadt.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/registry.py core/src/chreisplus/adapters/ics.py core/src/chreisplus/adapters/rss.py core/src/chreisplus/adapters/jsonld.py core/src/chreisplus/adapters/rest.py core/src/chreisplus/adapters/crawl.py core/src/chreisplus/adapters/manuell.py core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
Thread HttpConfig from the runner through every adapter fetch.

Instance http.yml now controls User-Agent and timeouts for live URLs.
EOF
)"
```

---

### Task 4: Crawl selector extraction (one page, `file:`)

**Files:**
- Create: `core/fixtures/programm.html`
- Create: `core/tests/adapters/test_crawl.py`
- Modify: `core/src/chreisplus/adapters/crawl.py`
- Modify: `core/pyproject.toml` (and lockfile via `uv add`)
- Modify: `core/tests/adapters/test_stubs.py` (drop `test_crawl_stub`)

**Interfaces:**
- Consumes: `Source.item_selector`, `Source.selectors`, `get_payload` / `read_payload`
- Produces: `crawl.fetch(...) -> list[dict]` whose keys are `selectors` names. Module constant `MAX_PAGES = 50` (used in Task 5).

- [ ] **Step 1: Add selectolax**

Run: `uv add --project core selectolax`

- [ ] **Step 2: Write `core/fixtures/programm.html`**

```html
<!DOCTYPE html>
<html lang="en">
  <body>
    <article class="grid-item">
      <h2>Open Ping-Pong</h2>
      <a href="https://example.org/events/ping">Ping</a>
      <time datetime="2026-08-12T18:00:00+02:00">12 Aug</time>
    </article>
    <article class="grid-item">
      <h2>Workshop</h2>
      <a href="https://example.org/events/workshop">Workshop</a>
      <time datetime="2026-08-13T10:00:00+02:00">13 Aug</time>
    </article>
  </body>
</html>
```

No Zürich names.

- [ ] **Step 3: Write failing `test_crawl.py`**

```python
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _src(**kwargs) -> Source:
    base = dict(
        id="prog",
        name="Prog",
        organisation={"name": "Org", "website": "https://example.org"},
        adapter="crawl",
        url="file:programm.html",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={"titel": "title"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        item_selector="article.grid-item",
        selectors={
            "title": "h2",
            "url": "a::attr(href)",
            "start": "time::attr(datetime)",
            "missing": ".nope",
        },
        pagination=None,
    )
    base.update(kwargs)
    return Source(**base)


def test_extracts_two_items_from_fixture():
    rows = fetch(_src(), FIXTURES)
    assert [r["title"] for r in rows] == ["Open Ping-Pong", "Workshop"]
    assert rows[0]["url"] == "https://example.org/events/ping"
    assert rows[0]["start"] == "2026-08-12T18:00:00+02:00"
    assert rows[0]["missing"] is None


def test_first_match_only(tmp_path: Path):
    html = b"<article class='grid-item'><h2>A</h2><h2>B</h2></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"title": "h2"})
    rows = fetch(src, tmp_path)
    assert rows == [{"title": "A"}]


def test_relative_href_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = b"<article class='grid-item'><a href='/events/a'>x</a></article>"
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(url="http://example.org/list", selectors={"url": "a::attr(href)"})
    rows = fetch(src, tmp_path)
    assert rows[0]["url"] == "http://example.org/events/a"
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_crawl.py -v`

Expected: FAIL (`NotImplementedError`)

- [ ] **Step 5: Implement `crawl.py` (single page only; pagination in Task 5)**

```python
from __future__ import annotations

import re
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

from selectolax.parser import HTMLParser

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

MAX_PAGES = 50
_ATTR = re.compile(r"^(.*)::attr\(([A-Za-z0-9_-]+)\)\s*$")


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    if not source.item_selector or not source.selectors:
        raise ValueError("crawl source requires item_selector and selectors")
    html = get_payload(source.url, fixtures_dir, http)
    return _extract_page(html, source, page_url=source.url)


def _extract_page(html: bytes, source: Source, *, page_url: str) -> list[dict[str, Any]]:
    tree = HTMLParser(html)
    rows: list[dict[str, Any]] = []
    try:
        nodes = tree.css(source.item_selector)
    except Exception as exc:
        raise ValueError(f"invalid item_selector {source.item_selector!r}") from exc
    for node in nodes:
        row: dict[str, Any] = {}
        for key, spec in source.selectors.items():
            row[key] = _extract_field(node, spec, page_url)
        rows.append(row)
    return rows


def _extract_field(node: Any, spec: str, page_url: str) -> str | None:
    match = _ATTR.fullmatch(spec.strip())
    if match:
        css, attr = match.group(1).strip(), match.group(2)
        if not css:
            raise ValueError(f"malformed selector {spec!r}")
        try:
            found = node.css(css)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        if not found:
            return None
        raw = found[0].attributes.get(attr.lower()) or found[0].attributes.get(attr)
        if raw is None:
            return None
        value = str(raw).strip()
        if attr.lower() in {"href", "src"}:
            return urljoin(page_url, value)
        return value
    try:
        found = node.css(spec)
    except Exception as exc:
        raise ValueError(f"invalid selector {spec!r}") from exc
    if not found:
        return None
    text = found[0].text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None
```

selectolax attribute names are typically lowercase; try both.

Zero `item_selector` matches → `[]` (not an exception).

- [ ] **Step 6: Remove `test_crawl_stub`**

Keep `test_manuell_stub`. Delete `test_crawl_stub`.

- [ ] **Step 7: Run tests**

Run: `uv run --project core pytest tests/adapters/test_crawl.py tests/adapters/test_stubs.py -v`

Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add core/pyproject.toml core/uv.lock core/src/chreisplus/adapters/crawl.py core/fixtures/programm.html core/tests/adapters/test_crawl.py core/tests/adapters/test_stubs.py
git commit -m "$(cat <<'EOF'
Extract crawl records with CSS selectors from saved HTML.

Selector-only path, no LLM; fixture HTML stays generic and offline.
EOF
)"
```

If the lockfile lives at `core/uv.lock` or repo-root `uv.lock`, add whichever `uv add` modified.

---

### Task 5: Pagination

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py`
- Modify: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Consumes: `Source.pagination`, `MAX_PAGES`, `get_payload`
- Produces: concatenated rows from page 1..n; raise on cap or URL cycle

Rules (spec §5.2):

- No `pagination` → current single-page behaviour (`source.url` only).
- `rel: next` → after each page, first `link[rel=next]` then `a[rel=next]`; `urljoin` against current page URL; `file:` relative href → `file:` sibling via `urljoin`.
- `url_template` → first fetch is template with `n=start` (default 1); **do not** also GET `source.url`. Example: `url=file:programm.html`, template `{url}?page={n}` → `file:programm.html?page=1`. For `file:` tests, put the first page at a path that matches the substituted string, **or** monkeypatch `get_payload` with a dict of url → bytes.
- Stop when a page has **zero** item nodes.
- `MAX_PAGES` including the first page: exceeding raises `ValueError` (must not return a prefix).
- Cycle (next URL already fetched) raises `ValueError`.

- [ ] **Step 1: Write failing pagination tests** in `test_crawl.py`

Use monkeypatch of `chreisplus.adapters.crawl.get_payload`:

```python
def test_rel_next_concatenates(monkeypatch: pytest.MonkeyPatch):
    pages = {
        "http://example.org/p1": (
            b"<article class='grid-item'><h2>A</h2></article>"
            b"<link rel='next' href='http://example.org/p2'>"
        ),
        "http://example.org/p2": b"<article class='grid-item'><h2>B</h2></article>",
    }
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: pages[url],
    )
    src = _src(
        url="http://example.org/p1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    rows = fetch(src, Path("."))
    assert [r["title"] for r in rows] == ["A", "B"]


def test_url_template_skips_bare_source_url(monkeypatch: pytest.MonkeyPatch):
    seen: list[str] = []
    pages = {
        "file:programm.html?page=1": b"<article class='grid-item'><h2>A</h2></article>",
        "file:programm.html?page=2": b"<html></html>",
    }

    def fake(url, fixtures_dir, http=None):
        seen.append(url)
        return pages[url]

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", fake)
    src = _src(
        url="file:programm.html",
        selectors={"title": "h2"},
        pagination={"url_template": "{url}?page={n}", "start": 1},
    )
    rows = fetch(src, Path("."))
    assert [r["title"] for r in rows] == ["A"]
    assert seen == ["file:programm.html?page=1", "file:programm.html?page=2"]


def test_page_cap_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("chreisplus.adapters.crawl.MAX_PAGES", 2)
    pages = {
        "http://example.org/1": (
            b"<article class='grid-item'><h2>A</h2></article>"
            b"<a rel='next' href='http://example.org/2'>"
        ),
        "http://example.org/2": (
            b"<article class='grid-item'><h2>B</h2></article>"
            b"<a rel='next' href='http://example.org/3'>"
        ),
        "http://example.org/3": b"<article class='grid-item'><h2>C</h2></article>",
    }
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: pages[url],
    )
    src = _src(
        url="http://example.org/1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    with pytest.raises(ValueError, match="exceeded"):
        fetch(src, Path("."))


def test_pagination_cycle_raises(monkeypatch: pytest.MonkeyPatch):
    html = (
        b"<article class='grid-item'><h2>A</h2></article>"
        b"<a rel='next' href='http://example.org/1'>"
    )
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(
        url="http://example.org/1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    with pytest.raises(ValueError, match="cycle"):
        fetch(src, Path("."))
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_crawl.py::test_rel_next_concatenates tests/adapters/test_crawl.py::test_url_template_skips_bare_source_url tests/adapters/test_crawl.py::test_page_cap_raises tests/adapters/test_crawl.py::test_pagination_cycle_raises -v`

Expected: FAIL (only first page returned, or `seen` includes `file:programm.html`)

- [ ] **Step 3: Implement pagination in `fetch`**

Replace `fetch` with this loop (keep `_extract_page` / `_extract_field` from Task 4). After extracting page number `MAX_PAGES`, if a further next/template URL exists, raise — do not return the prefix.

```python
def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    if not source.item_selector or not source.selectors:
        raise ValueError("crawl source requires item_selector and selectors")
    pagination = source.pagination or {}
    if "url_template" in pagination:
        n = int(pagination.get("start") or 1)
        url: str | None = pagination["url_template"].format(url=source.url, n=n)
    else:
        n = 0
        url = source.url
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    pages = 0
    while url is not None:
        pages += 1
        if pages > MAX_PAGES:
            raise ValueError(f"crawl pagination exceeded {MAX_PAGES} pages")
        if url in seen:
            raise ValueError(f"crawl pagination cycle at {url}")
        seen.add(url)
        html = get_payload(url, fixtures_dir, http)
        page_rows = _extract_page(html, source, page_url=url)
        if not page_rows:
            break
        rows.extend(page_rows)
        if "url_template" in pagination:
            n += 1
            url = pagination["url_template"].format(url=source.url, n=n)
        elif pagination.get("rel") == "next":
            url = _rel_next(html, url)
        else:
            url = None
        if url is not None and pages >= MAX_PAGES:
            raise ValueError(f"crawl pagination exceeded {MAX_PAGES} pages")
    return rows


def _rel_next(html: bytes, page_url: str) -> str | None:
    tree = HTMLParser(html)
    for css in ("link[rel=next]", "a[rel=next]"):
        found = tree.css(css)
        if found:
            href = found[0].attributes.get("href")
            if href:
                return urljoin(page_url, href.strip())
    return None
```

- [ ] **Step 4: Run crawl tests**

Run: `uv run --project core pytest tests/adapters/test_crawl.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py
git commit -m "$(cat <<'EOF'
Paginate crawl listings with rel=next or a URL template.

A page cap or cycle raises so a partial fetch cannot delete unseen entries.
EOF
)"
```

---

### Task 6: `beispiel-stadt` crawl source and e2e

**Files:**
- Create: `core/beispiel-stadt/quellen/programm.yml`
- Modify: `core/tests/test_e2e_beispiel_stadt.py`
- Modify: `core/fixtures/programm.html` (already from Task 4)

**Interfaces:**
- Consumes: working `crawl.fetch` on `file:programm.html`
- Produces: `data/aktivitaeten/programm/*.json` after `--force`; `OK_ADAPTERS` includes `crawl`

- [ ] **Step 1: Write `programm.yml`**

```yaml
id: programm
name: Test Programm
organisation:
  name: Test Org
  website: https://example.org
adapter: crawl
url: file:programm.html
frequenz: woechentlich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: h2
  url: a::attr(href)
  start: time::attr(datetime)
mapping:
  titel: title
  start: start
  weblokalisierung: url
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
```

No `beschreibung` selector (spec §6.1). No `pagination`.

- [ ] **Step 2: Extend e2e assertions**

In `core/tests/test_e2e_beispiel_stadt.py`:

```python
OK_ADAPTERS = {"ics", "rss", "jsonld", "rest", "crawl"}
SOURCE_ADAPTER = {
    "kalender": "ics",
    "feed": "rss",
    "jsonld": "jsonld",
    "orte": "rest",
    "raeume": "rest",
    "programm": "crawl",
}
```

In `test_force_run_writes_all_entity_types` (or a new test next to it) assert:

```python
assert any((data / "aktivitaeten" / "programm").glob("*.json"))
assert source_by_id(report, "programm")["status"] == "ok"
```

`test_second_run_empty_data_diff` already covers empty `data/` diff; no extra test if programm is in the instance copy.

- [ ] **Step 3: Run e2e**

Run: `uv run --project core pytest tests/test_e2e_beispiel_stadt.py tests/adapters/test_crawl.py tests/test_runner.py -v`

Expected: PASS

- [ ] **Step 4: Full pytest + beispiel-stadt CLI twice**

Run:

```bash
uv run --project core pytest -v
uv run --project core chreisplus run --instance core/beispiel-stadt --force
uv run --project core chreisplus run --instance core/beispiel-stadt --force
```

Second CLI run: `git diff -- core/beispiel-stadt/data` must be empty if data is gitignored; if the instance data is not committed, just assert the second run’s report has `changed == 0` for `programm` (e2e already does this on a copy). Do **not** commit `core/beispiel-stadt/data/`.

Grep: `rg -n 'Zürich|gz-zh|Affoltern' core/src/chreisplus` must have no matches (existing `Never import instance-zuerich` docstring is the only mention of that path).

- [ ] **Step 5: Commit**

```bash
git add core/beispiel-stadt/quellen/programm.yml core/tests/test_e2e_beispiel_stadt.py
git commit -m "$(cat <<'EOF'
Prove crawl on beispiel-stadt with a saved HTML fixture.

CI can run the adapter offline; two --force runs keep data/ stable.
EOF
)"
```

---

## Spec coverage (self-review)

| Spec | Task |
|------|------|
| §0 build decision | (docs only) |
| §3 `http.py` + `files.py` + `crawl.py` | 2, 4 |
| §3.1 `fetch(..., http=)` | 3 |
| §4 register fields / if-then | 1 |
| §4.3 `http.yml` | 2, 3 |
| §5.1 selectors, `::attr`, first match, whitespace, urljoin | 4 |
| §5.2 pagination, cap, cycle, url_template first URL | 5 |
| §5.3 robots, UA, retries, rate limit, no httpx | 2 |
| §6 beispiel-stadt, no beschreibung | 6 |
| §6.1 no cap in crawl.py | 4 (do not add) |
| §7 empty list vs raise | 4, 5 |
| §9 retarget manuell | 1 |
| §9 drop crawl stub test | 4 |
| §11 Recon-Prompt | out of plan |

No LLM tests. No Playwright.
