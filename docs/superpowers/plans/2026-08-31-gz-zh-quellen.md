# GZ Zürich Quellen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect all Zürcher Gemeinschaftszentren as one shared Aktivität crawl (WP-AJAX listing) plus one Treffpunkt crawl (`/standorte/`), with rhythm heuristic, stable `treffpunkt_id`, and working `kategorien_mapping`.

**Architecture:** Extend crawl `pagination` with `wordpress_ajax` (GET nonce → POST `more_post_ajax` → parse `content` HTML). Add `http.post`. Transform helpers parse Termin-tables and GZ URL slugs. Wire unused `kategorien_mapping` in the pipeline. Zürich-specific CSS and mappings live only in `instance-zuerich/quellen/*.yml`; fixtures keep CI offline.

**Tech Stack:** Python 3.12, uv, pytest, selectolax, stdlib `urllib` (GET + POST). No Playwright, no LLM, no Firecrawl.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md`
- Vocabulary: **Aktivität** / **Treffpunkt** only (no Veranstaltung/Angebot in docs, comments, or YAML `name` fields)
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`
- Do not touch `core/web/`
- `core/src/chreisplus/` must contain no Zürich marketing copy and must never import `instance-zuerich/`
- No network in CI except optional `HTTPServer` on `127.0.0.1`; never fetch `gz-zh.ch` in tests
- `instance-zuerich/data/**/*.json` is gitignored — do not force-add generated data
- Commits: no `.cursor/`, `node_modules/`, or generated `beispiel-stadt/data/`
- zsh: do not paste `# comments` on the same line as a command
- Run tests from repo root: `uv run --project core pytest …`
- Work on branch `feat/gz-zh-quelle` (already created from `main`)

## File map

| Path | Responsibility |
|------|----------------|
| `core/schemas/quelle.json` | Third `pagination` variant `wordpress_ajax` |
| `core/src/chreisplus/adapters/http.py` | `post(url, data, http=…)` with same UA/rate/retries/robots as `get` |
| `core/src/chreisplus/adapters/crawl.py` | Self-node `::attr`; `wordpress_ajax` fetch path; JSON `file:` shortcut |
| `core/src/chreisplus/transform/termine.py` | Parse popover HTML → `start`/`ende` or `wiederholung` |
| `core/src/chreisplus/transform/treffpunkt_ref.py` | URL → `tp_gz-<slug>` |
| `core/src/chreisplus/transform/kategorien_map.py` | Apply `kategorien_mapping` to raw Sparte string(s) |
| `core/src/chreisplus/transform/pipeline.py` | Call the three helpers; title cleanup |
| `core/fixtures/gz-zh-listing.json` | Frozen AJAX JSON (`content` + `found` + `status`) |
| `core/fixtures/gz-zh-standorte.html` | Frozen standorte listing |
| `core/fixtures/gz-zh-ajax-posts.html` | Tiny HTML with `ajax_posts` for nonce unit tests |
| `core/tests/adapters/test_http_post.py` | POST behaviour |
| `core/tests/adapters/test_crawl.py` | Extend for self-attr + wordpress_ajax |
| `core/tests/transform/test_termine.py` | Rhythm heuristic |
| `core/tests/transform/test_treffpunkt_ref.py` | Slug helper |
| `core/tests/transform/test_kategorien_map.py` | Mapping helper |
| `core/tests/transform/test_pipeline.py` | Integration of helpers |
| `core/tests/register/test_loader.py` | Schema load for wordpress_ajax |
| `core/tests/test_e2e_gz_zh.py` | Offline e2e for both sources |
| `instance-zuerich/quellen/gz-zh.yml` | Live Aktivität source |
| `instance-zuerich/quellen/gz-zh-standorte.yml` | Live Treffpunkt source |

---

### Task 1: Register schema — `wordpress_ajax` pagination

**Files:**
- Modify: `core/schemas/quelle.json` (pagination `oneOf`)
- Modify: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: existing `validate_quelle` / `load_quelle_file` (pagination already copied as `dict`)
- Produces: valid pagination shape  
  `{"wordpress_ajax": {"action": str, "type": str, "source"?: str, "qty"?: int}}`

- [ ] **Step 1: Write the failing register tests**

Append to `core/tests/register/test_loader.py`:

```python
def test_load_crawl_pagination_wordpress_ajax(tmp_path: Path):
    extra = (
        "pagination:\n"
        "  wordpress_ajax:\n"
        "    action: more_post_ajax\n"
        "    type: angebote\n"
        "    source: default\n"
        "    qty: 2000\n"
    )
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL + extra, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.pagination == {
        "wordpress_ajax": {
            "action": "more_post_ajax",
            "type": "angebote",
            "source": "default",
            "qty": 2000,
        }
    }


def test_pagination_wordpress_ajax_and_rel_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "item_selector": "article",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "pagination": {
            "rel": "next",
            "wordpress_ajax": {"action": "more_post_ajax", "type": "angebote"},
        },
    }
    assert validate_quelle(raw)


def test_wordpress_ajax_requires_action_and_type():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "item_selector": "article",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "pagination": {"wordpress_ajax": {"type": "angebote"}},
    }
    assert validate_quelle(raw)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/register/test_loader.py::test_load_crawl_pagination_wordpress_ajax core/tests/register/test_loader.py::test_pagination_wordpress_ajax_and_rel_is_invalid core/tests/register/test_loader.py::test_wordpress_ajax_requires_action_and_type -v`

Expected: load test FAIL (schema rejects unknown shape) and/or validation assertions fail until schema updated.

- [ ] **Step 3: Update `quelle.json` pagination `oneOf`**

Replace the `pagination` property with:

```json
"pagination": {
  "type": "object",
  "oneOf": [
    {
      "additionalProperties": false,
      "required": ["rel"],
      "properties": {
        "rel": {"const": "next"}
      }
    },
    {
      "additionalProperties": false,
      "required": ["url_template"],
      "properties": {
        "url_template": {"type": "string", "minLength": 1},
        "start": {"type": "integer", "minimum": 1}
      }
    },
    {
      "additionalProperties": false,
      "required": ["wordpress_ajax"],
      "properties": {
        "wordpress_ajax": {
          "type": "object",
          "additionalProperties": false,
          "required": ["action", "type"],
          "properties": {
            "action": {"type": "string", "minLength": 1},
            "type": {"type": "string", "minLength": 1},
            "source": {"type": "string", "minLength": 1},
            "qty": {"type": "integer", "minimum": 1}
          }
        }
      }
    }
  ]
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/register/test_loader.py -v`

Expected: PASS (including existing pagination tests).

- [ ] **Step 5: Commit**

```bash
git add core/schemas/quelle.json core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
feat: allow wordpress_ajax crawl pagination in quelle schema

EOF
)"
```

---

### Task 2: HTTP POST helper

**Files:**
- Modify: `core/src/chreisplus/adapters/http.py`
- Create: `core/tests/adapters/test_http_post.py`

**Interfaces:**
- Consumes: `HttpConfig`, existing rate-limit / retry patterns in `_http_get`
- Produces: `post(url: str, data: dict[str, str], http: HttpConfig | None = None) -> bytes`  
  Form body `application/x-www-form-urlencoded`; same UA, timeout, retries (429/5xx), robots check as `get`.

- [ ] **Step 1: Write the failing test**

```python
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

from chreisplus.adapters.http import HttpConfig, post


def test_post_sends_form_body_and_user_agent():
    seen: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            seen["body"] = self.rfile.read(length).decode()
            seen["ua"] = self.headers.get("User-Agent")
            seen["ct"] = self.headers.get("Content-Type")
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok":true}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        cfg = HttpConfig(user_agent="chreisplus-test/0.1", rate_limit_seconds=0, max_retries=0)
        # Bypass robots for loopback: write empty allow-all via robots_cache after first call,
        # or pre-seed RobotFileParser that allows all.
        from urllib.robotparser import RobotFileParser

        rp = RobotFileParser()
        rp.parse("User-agent: *\nAllow: /\n".splitlines())
        cfg.robots_cache[f"127.0.0.1:{port}"] = rp
        body = post(
            f"http://127.0.0.1:{port}/wp/wp-admin/admin-ajax.php",
            {"action": "more_post_ajax", "nonce": "abc", "params[page]": "1"},
            cfg,
        )
        assert body == b'{"ok":true}'
        assert seen["ua"] == "chreisplus-test/0.1"
        assert "application/x-www-form-urlencoded" in (seen["ct"] or "")
        assert "action=more_post_ajax" in seen["body"]
        assert "nonce=abc" in seen["body"]
    finally:
        server.shutdown()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/adapters/test_http_post.py::test_post_sends_form_body_and_user_agent -v`

Expected: FAIL with `ImportError` or `AttributeError: post`

- [ ] **Step 3: Implement `post`**

In `http.py`, add (factor shared retry/rate-limit with GET if clean; otherwise mirror `_http_get`):

```python
from urllib.parse import urlencode

def post(url: str, data: dict[str, str], http: HttpConfig | None = None) -> bytes:
    cfg = http if http is not None else HttpConfig()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"unsupported url scheme: {url!r}")
    if not _robots_allowed(cfg, parsed.scheme, parsed.netloc, url):
        raise PermissionError(f"robots.txt disallows {url}")
    return _http_post(url, data, cfg)


def _http_post(url: str, data: dict[str, str], cfg: HttpConfig) -> bytes:
    host = urlparse(url).hostname or ""
    last = cfg.last_start.get(host)
    if last is not None:
        wait = cfg.rate_limit_seconds - (cfg.monotonic() - last)
        if wait > 0:
            cfg.sleep(wait)
    cfg.last_start[host] = cfg.monotonic()

    body = urlencode(data).encode("utf-8")
    request = Request(
        url,
        data=body,
        headers={
            "User-Agent": cfg.user_agent,
            "Content-Type": "application/x-www-form-urlencoded",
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
            retry_after = exc.headers.get("Retry-After") if exc.headers is not None else None
            if retry_after is not None and retry_after.strip().isdigit():
                wait = int(retry_after)
            cfg.sleep(wait)
            cfg.last_start[host] = cfg.monotonic()
    raise RuntimeError("unreachable")
```

- [ ] **Step 4: Run test to verify it passes**

Run: `uv run --project core pytest core/tests/adapters/test_http_post.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/http.py core/tests/adapters/test_http_post.py
git commit -m "$(cat <<'EOF'
feat: add HTTP POST helper for form-encoded crawl AJAX

EOF
)"
```

---

### Task 3: Crawl — self-node `::attr` + `wordpress_ajax`

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py`
- Modify: `core/tests/adapters/test_crawl.py`
- Create: `core/fixtures/gz-zh-ajax-posts.html` (minimal)
- Create: `core/fixtures/gz-zh-listing.json` (2–3 synthetic cards in `content`)

**Interfaces:**
- Consumes: `http.post`, `get_payload`, `Source.pagination["wordpress_ajax"]`
- Produces:
  - `_extract_field`: `::attr(name)` with empty CSS → attribute on the **item node**
  - `fetch`: when `wordpress_ajax` set:
    - if `source.url` is `file:*.json` → parse JSON, use `content` (no nonce GET)
    - else GET `source.url` → `_parse_ajax_posts(html) -> (ajax_url, nonce)` → POST pages → extract
  - `parse_ajax_posts(html: bytes) -> tuple[str, str]` (public for unit test)
  - Completeness: `len(rows) == found` or raise `ValueError`

- [ ] **Step 1: Write failing tests**

Add to `test_crawl.py`:

```python
def test_self_attr_on_item_node(tmp_path: Path):
    html = (
        b"<article class='grid-item' data-link='https://example.org/a/'>"
        b"<h2>A</h2></article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(
        url="file:one.html",
        selectors={"url": "::attr(data-link)", "title": "h2"},
    )
    rows = fetch(src, tmp_path)
    assert rows == [{"url": "https://example.org/a/", "title": "A"}]


def test_wordpress_ajax_file_json_fixture(tmp_path: Path):
    content = (
        "<article class='grid-item' data-link='https://example.org/gz-x/angebote/a/'>"
        "<h2 class='entry-title'>Alpha</h2>"
        "<div class='location'>GZ X</div>"
        "</article>"
        "<article class='grid-item' data-link='https://example.org/gz-x/angebote/b/'>"
        "<h2 class='entry-title'>Beta</h2>"
        "<div class='location'>GZ X</div>"
        "</article>"
    )
    payload = {
        "status": 200,
        "found": 2,
        "num_all_pages": 1,
        "content": content,
    }
    import json

    (tmp_path / "listing.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _src(
        url="file:listing.json",
        selectors={
            "title": ".entry-title",
            "url": "::attr(data-link)",
            "location": ".location",
        },
        pagination={
            "wordpress_ajax": {
                "action": "more_post_ajax",
                "type": "angebote",
                "qty": 2000,
            }
        },
    )
    rows = fetch(src, tmp_path)
    assert [r["title"] for r in rows] == ["Alpha", "Beta"]
    assert rows[0]["url"] == "https://example.org/gz-x/angebote/a/"


def test_wordpress_ajax_incomplete_raises(tmp_path: Path):
    import json

    payload = {
        "status": 200,
        "found": 5,
        "num_all_pages": 1,
        "content": "<article class='grid-item'><h2>Only</h2></article>",
    }
    (tmp_path / "listing.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _src(
        url="file:listing.json",
        selectors={"title": "h2"},
        pagination={"wordpress_ajax": {"action": "more_post_ajax", "type": "angebote"}},
    )
    with pytest.raises(ValueError, match="incomplete"):
        fetch(src, tmp_path)


def test_parse_ajax_posts_nonce():
    from chreisplus.adapters.crawl import parse_ajax_posts

    html = (
        b'<script>var ajax_posts = {"ajax_url":"https://example.org/wp/wp-admin/admin-ajax.php",'
        b'"nonce":"deadbeef"};</script>'
    )
    assert parse_ajax_posts(html) == (
        "https://example.org/wp/wp-admin/admin-ajax.php",
        "deadbeef",
    )
```

Also write `core/fixtures/gz-zh-listing.json` with the same shape as the happy-path test (2 cards is enough for CI; names generic, may use `gz-oerlikon` paths for slug tests later). Prefer **generic example.org** host in fixtures to avoid implying live fetch.

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/adapters/test_crawl.py::test_self_attr_on_item_node core/tests/adapters/test_crawl.py::test_wordpress_ajax_file_json_fixture core/tests/adapters/test_crawl.py::test_wordpress_ajax_incomplete_raises core/tests/adapters/test_crawl.py::test_parse_ajax_posts_nonce -v`

Expected: FAIL

- [ ] **Step 3: Implement in `crawl.py`**

1. In `_extract_field`, when `::attr` match has empty CSS, read attribute from `node` itself (selectolax node `.attributes`).
2. Add `parse_ajax_posts(html: bytes) -> tuple[str, str]` using regex on `ajax_posts = {…}`.
3. At start of `fetch`, if `"wordpress_ajax" in (source.pagination or {})`:
   - Branch `_fetch_wordpress_ajax(source, fixtures_dir, http)` and return.
4. `_fetch_wordpress_ajax`:
   - If `source.url.startswith("file:")` and path ends with `.json`: `payload = json.loads(get_payload(...))`; validate `status==200`; html = `payload["content"].encode()`; rows = `_extract_page(...)`; if `payload.get("found") is not None` and `len(rows) != int(found)`: raise `ValueError("crawl wordpress_ajax incomplete: …")`; return rows.
   - Else (live): GET listing via `get_payload(source.url, …)`; `ajax_url, nonce = parse_ajax_posts(...)`; build form dict from pagination config (`action`, `nonce`, `params[page]`, `params[qty]` default 2000, `params[type]`, `params[source]` default `default`, `params[people]=0`, `params[s]=`); `import chreisplus.adapters.http as http_mod` → `http_mod.post(ajax_url, form, http)`; parse JSON; same completeness rules; if `num_all_pages > 1`, loop `page` 2… with same qty until complete or `MAX_PAGES`.
5. Do **not** extract items from the nonce GET body.

- [ ] **Step 4: Run crawl tests**

Run: `uv run --project core pytest core/tests/adapters/test_crawl.py -v`

Expected: PASS (old + new)

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py core/fixtures/gz-zh-listing.json core/fixtures/gz-zh-ajax-posts.html
git commit -m "$(cat <<'EOF'
feat: crawl wordpress_ajax pagination and self-node attrs

EOF
)"
```

---

### Task 4: Transform helpers — termine, treffpunkt_ref, kategorien_map

**Files:**
- Create: `core/src/chreisplus/transform/termine.py`
- Create: `core/src/chreisplus/transform/treffpunkt_ref.py`
- Create: `core/src/chreisplus/transform/kategorien_map.py`
- Create: `core/tests/transform/test_termine.py`
- Create: `core/tests/transform/test_treffpunkt_ref.py`
- Create: `core/tests/transform/test_kategorien_map.py`

**Interfaces:**

```python
# termine.py
@dataclass(frozen=True)
class TerminResult:
    start: str | None
    ende: str | None
    wiederholung: str | None

class TerminError(ValueError):
    ...

def apply_termine(*, termine_html: str | None, nextdate2: str | None = None, nextdate: str | None = None) -> TerminResult:
    """Raise TerminError if no usable dates."""

# treffpunkt_ref.py
def treffpunkt_id_from_url(url: str | None) -> str | None:
    """Return tp_gz-<slug> or None if path has no /gz-<slug>/."""

# kategorien_map.py
def apply_kategorien_mapping(
    raw_sparten: str | list[str] | None,
    mapping: dict[str, list[str]] | None,
    defaults: list[str] | None,
) -> list[str]:
    """Split/lookup/union; fall back to defaults; raise ValueError if empty result."""
```

Weekday compact labels (German): Mo→montags, Di→dienstags, Mi→mittwochs, Do→donnerstags, Fr→freitags, Sa→samstags, So→sonntags.

ISO datetime format: match ICS pipeline samples like `2026-08-12T18:00:00` (with or without offset — pick **without offset** wall time `YYYY-MM-DDTHH:MM:SS` unless existing normalize expects otherwise; inspect one ICS fixture and match).

- [ ] **Step 1: Write failing unit tests**

`test_termine.py`:

```python
from chreisplus.transform.termine import TerminError, apply_termine
import pytest

TABLE_ONE = (
    "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
)
TABLE_RHYTHM = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>07.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>14.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "</table>"
)
TABLE_MIXED = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mi.</td><td>02.09.2026</td><td>18:00–19:00 Uhr</td></tr>"
    "</table>"
)


def test_single_termin_sets_start_ende():
    r = apply_termine(termine_html=TABLE_ONE)
    assert r.wiederholung is None
    assert r.start == "2026-08-31T10:15:00"
    assert r.ende == "2026-08-31T11:15:00"


def test_same_weekday_time_compact_wiederholung():
    r = apply_termine(termine_html=TABLE_RHYTHM)
    assert r.start is None
    assert r.wiederholung == "montags 10:15–11:15 · 3 Termine"


def test_mixed_termine_summary():
    r = apply_termine(termine_html=TABLE_MIXED)
    assert r.wiederholung is not None
    assert "2" in r.wiederholung
    assert r.start is None


def test_empty_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, nextdate2=None)
```

`test_treffpunkt_ref.py`:

```python
from chreisplus.transform.treffpunkt_ref import treffpunkt_id_from_url

def test_extracts_gz_slug():
    assert (
        treffpunkt_id_from_url("https://gz-zh.ch/gz-oerlikon/angebote/zumbini/")
        == "tp_gz-oerlikon"
    )

def test_missing_returns_none():
    assert treffpunkt_id_from_url("https://example.org/other/") is None
```

`test_kategorien_map.py`:

```python
from chreisplus.transform.kategorien_map import apply_kategorien_mapping

def test_multi_sparten_union():
    mapping = {
        "Bewegung/Tanz": ["machen"],
        "Sprachen/Literatur": ["lernen"],
    }
    assert apply_kategorien_mapping(
        "Bewegung/Tanz, Sprachen/Literatur", mapping, ["treffen"]
    ) == ["machen", "lernen"]

def test_unknown_falls_back_to_defaults():
    assert apply_kategorien_mapping("Unbekannt", {"Spiel": ["spielen"]}, ["treffen"]) == [
        "treffen"
    ]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/transform/test_termine.py core/tests/transform/test_treffpunkt_ref.py core/tests/transform/test_kategorien_map.py -v`

Expected: FAIL (import errors)

- [ ] **Step 3: Implement the three modules**

Parse table rows with selectolax or regex on `<tr>…</tr>`. Accept en-dash `–` and hyphen `-` in time ranges. Strip `Uhr`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_termine.py core/tests/transform/test_treffpunkt_ref.py core/tests/transform/test_kategorien_map.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/termine.py core/src/chreisplus/transform/treffpunkt_ref.py core/src/chreisplus/transform/kategorien_map.py core/tests/transform/test_termine.py core/tests/transform/test_treffpunkt_ref.py core/tests/transform/test_kategorien_map.py
git commit -m "$(cat <<'EOF'
feat: add termin rhythm, treffpunkt slug, and category map helpers

EOF
)"
```

---

### Task 5: Wire helpers into `transform_record`

**Files:**
- Modify: `core/src/chreisplus/transform/pipeline.py`
- Modify: `core/tests/transform/test_pipeline.py`

**Interfaces:**
- After `map_record` / defaults:
  1. If `source.kategorien_mapping` is set: treat `doc["kategorien"]` as raw Sparte string (or list); replace with `apply_kategorien_mapping(...)`. If mapping unset, keep today’s defaults behaviour.
  2. If raw contains `termine_html` or `nextdate2`/`nextdate`: call `apply_termine`; on `TerminError` return `TransformError` with fields `["start", "wiederholung"]`.
  3. Else if mapped `start` already set (ICS path), leave unchanged.
  4. If `doc.get("treffpunkt_id")` is None and `weblokalisierung` or raw `url` present: set from `treffpunkt_id_from_url`.
  5. Clean `titel` string: remove trailing `, GZ …` / collapse sr-only leftovers via regex `,\s*GZ\s+\S+$` before `normalize`.

- [ ] **Step 1: Write failing pipeline tests**

```python
def test_pipeline_applies_termine_and_treffpunkt_and_kategorien():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={
            "Bewegung/Tanz": ["machen"],
            "Treffs/Gruppen": ["treffen"],
        },
        defaults={"kategorien": ["treffen"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "termine_html": (
            "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:00–11:00 Uhr</td></tr>"
            "<tr><td>Mo.</td><td>07.09.2026</td><td>10:00–11:00 Uhr</td></tr></table>"
        ),
    }
    result = transform_record(raw, source, INSTANCE, now_iso="2026-08-31T12:00:00+02:00")
    assert not isinstance(result, TransformError), result
    assert result["wiederholung"] == "montags 10:00–11:00 · 2 Termine"
    assert result["treffpunkt_id"] == "tp_gz-oerlikon"
    assert result["kategorien"] == ["machen"]
    assert result["titel"] == {"de": "Yoga"}
```

Note: `beispiel-stadt` kategorien are `food`/`make`/`meet`. For this test either:

- use `defaults` only and map to `meet`, **or**
- point `instance_dir` at a tmp copy of `instance-zuerich` kategorien, **or**
- map to `meet` in the test’s `kategorien_mapping` values.

Use **`meet`** in the test mapping values so `INSTANCE = beispiel-stadt` keeps working:

```python
kategorien_mapping={"Bewegung/Tanz": ["meet"]},
defaults={"kategorien": ["meet"]},
```

Assert `result["kategorien"] == ["meet"]`.

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_pipeline.py::test_pipeline_applies_termine_and_treffpunkt_and_kategorien -v`

Expected: FAIL (helpers not wired / titel not cleaned)

- [ ] **Step 3: Implement pipeline wiring**

Minimal changes in `transform_record` only — keep ICS sources green (no `termine_html` in raw → skip termin helper).

- [ ] **Step 4: Run full transform + existing pipeline tests**

Run: `uv run --project core pytest core/tests/transform/ -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/pipeline.py core/tests/transform/test_pipeline.py
git commit -m "$(cat <<'EOF'
feat: wire termin, treffpunkt, and category mapping into transform

EOF
)"
```

---

### Task 6: Fixtures + offline e2e (both entity types)

**Files:**
- Create/update: `core/fixtures/gz-zh-listing.json` (include `termine_html` + sparten on cards)
- Create: `core/fixtures/gz-zh-standorte.html`
- Create: `core/tests/test_e2e_gz_zh.py`

**Interfaces:**
- E2E builds a temp instance with `kategorien.yml` (copy Zürich keys or beispiel keys consistently), `geo/quartiere.geojson` from beispiel-stadt, two `quellen/*.yml` with `file:` URLs into `core/fixtures`, runs `chreisplus run --force` twice, asserts no diff and schema-valid files.

Standorte fixture (minimal, 2 centres):

```html
<ul class="standorte-list">
  <li class="standort" data-slug="gz-oerlikon">
    <a class="name" href="https://example.org/gz-oerlikon/">GZ Oerlikon</a>
    <p class="address">Schwamendingenstrasse 15, 8050 Zürich</p>
  </li>
  <li class="standort" data-slug="gz-affoltern">
    <a class="name" href="https://example.org/gz-affoltern/">GZ Affoltern</a>
    <p class="address">Zehntenhausstrasse 21, 8046 Zürich</p>
  </li>
</ul>
```

If live `/standorte/` markup differs, adjust selectors in Task 7 after a single offline saved HTML — e2e stays on this fixture shape.

Treffpunkt YAML in the test:

```yaml
item_selector: li.standort
selectors:
  name: a.name
  gz_slug: ::attr(data-slug)
  address: .address
  url: a.name::attr(href)
mapping:
  titel: name
  slug: gz_slug
  adresse: address
  weblokalisierung: url
defaults:
  kategorien: [meet]
  lat: null
  lon: null
external_id: gz_slug
```

Assert stored treffpunkt id `tp_gz-oerlikon` and Aktivität `treffpunkt_id` matches.

- [ ] **Step 1: Write failing e2e test** that expects `tp_gz-oerlikon` and at least one Aktivität with `wiederholung` or `start`.

- [ ] **Step 2: Run e2e — expect FAIL** until fixtures/YAMLs in temp instance are complete.

- [ ] **Step 3: Finish fixtures + make e2e pass**

Run: `uv run --project core pytest core/tests/test_e2e_gz_zh.py -v`

- [ ] **Step 4: Second `--force` idempotency** already inside the test (compare trees or hashes).

- [ ] **Step 5: Commit**

```bash
git add core/fixtures/gz-zh-listing.json core/fixtures/gz-zh-standorte.html core/tests/test_e2e_gz_zh.py
git commit -m "$(cat <<'EOF'
test: offline e2e for shared GZ Aktivität and Treffpunkt crawl

EOF
)"
```

---

### Task 7: Live `instance-zuerich` Quellen YAMLs

**Files:**
- Create: `instance-zuerich/quellen/gz-zh.yml`
- Create: `instance-zuerich/quellen/gz-zh-standorte.yml`

**Interfaces:**
- Live HTTPS URLs; `frequenz: woechentlich`; `lizenz: urheberrecht-vorbehalten`; `bildrechte: keine`; `aktiv: true`
- Aktivität: `pagination.wordpress_ajax` as in spec; selectors locked to real markup (`article.grid-item`, `::attr(data-link)`, `.entry-title`, `.location`, `.cat-title`, popover `a[data-content]::attr(data-content)` or whatever matches saved live HTML)
- `kategorien_mapping` full table from spec §5.4 targeting instance keys `essen|machen|lernen|spielen|treffen`
- `defaults.kategorien: [treffen]`
- Standorte: plain crawl; after one manual save of `/standorte/` HTML into a scratch file, set `item_selector`/`selectors` to match reality (update fixture in Task 6 if the real DOM differs — keep e2e green)

- [ ] **Step 1: Author both YAML files** (validate with a tiny script or pytest that `load_quelle_file` succeeds against `instance-zuerich/kategorien.yml` presence).

Add `core/tests/test_zuerich_gz_quellen_load.py`:

```python
from pathlib import Path

from chreisplus.register.loader import load_quelle_file

# core/tests/this_file.py → parents[2] = repo root
INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_gz_quellen_load():
    a = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    t = load_quelle_file(INSTANCE / "quellen" / "gz-zh-standorte.yml")
    assert a.adapter == "crawl" and a.entitaet == "aktivitaet"
    assert t.adapter == "crawl" and t.entitaet == "treffpunkt"
    assert "wordpress_ajax" in (a.pagination or {})
```

- [ ] **Step 2: Run load test**

Run: `uv run --project core pytest core/tests/test_zuerich_gz_quellen_load.py -v`

Expected: PASS

- [ ] **Step 3: Optional operator live dry-run** (not CI):  
`uv run --project core chreisplus run --instance instance-zuerich --force --dry-run`  
If dry-run unsupported, run without writing only if CLI allows; otherwise document live run for the human. Do **not** fail the task if network/robots blocks in the agent environment — YAML + load test is the gate.

- [ ] **Step 4: Commit**

```bash
git add instance-zuerich/quellen/gz-zh.yml instance-zuerich/quellen/gz-zh-standorte.yml core/tests/test_zuerich_gz_quellen_load.py
git commit -m "$(cat <<'EOF'
feat: register GZ Zürich Aktivität and Treffpunkt crawl sources

EOF
)"
```

---

### Task 8: Full regression + spec checklist

**Files:** none new unless a fix is required

- [ ] **Step 1: Run full core test suite**

Run: `uv run --project core pytest -v`

Expected: PASS

- [ ] **Step 2: Spec coverage check** (agent): confirm each §9 acceptance item has a test; confirm non-goals untouched (`core/web/`, no detail-page fetch).

- [ ] **Step 3: Commit any fixes** only if Step 1 forced changes; otherwise done.

```bash
git status -sb
```

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|------------------|------|
| Shared Aktivität source via WP-AJAX | 3, 7 |
| Treffpunkt source `/standorte/` | 6, 7 |
| `wordpress_ajax` pagination schema | 1 |
| HTTP POST | 2 |
| Self `data-link` attr | 3 |
| Rhythm heuristic B | 4, 5 |
| Stable `tp_gz-<slug>` | 4, 5, 6 |
| `kategorien_mapping` applied | 4, 5 |
| Licence / frequenz / no beschreibung | 7 |
| Fixtures + idempotent e2e | 6 |
| No soft SSR-24 fallback | 3 incomplete raise |
| No `core/web/` | Global constraints |
| Detail pages follow-up | Non-goal / omitted |

No TBD placeholders remain in task steps.
