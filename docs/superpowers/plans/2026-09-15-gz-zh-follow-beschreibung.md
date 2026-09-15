# GZ Follow-Beschreibung Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Crawl sources can `follow` each record URL; GZ Aktivitäten store the detail `.partial` block as `beschreibung.de`.

**Architecture:** Add optional `CrawlFollow` to the crawl source contract. After listing and enrichments, `_apply_follow` fetches each record URL sequentially through `get_payload`, removes `exclude` nodes, extracts document-level selectors (including `::html`), and maps `detail` through existing `html_text`. Individual fetch failures warn; `required: false` on GZ keeps the listing.

**Tech Stack:** Python 3.12, uv, pytest, selectolax, existing `adapters/http.py` (no new HTTP client).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-15-gz-zh-follow-beschreibung-design.md`
- Vocabulary: **Aktivität** / **Treffpunkt** only
- `core/src/chreisplus/` must never import `instance-zuerich/` and must not hardcode `gz-zh` or `.partial`
- Do not touch `core/web/`
- No network in CI except optional `HTTPServer` on `127.0.0.1`; never fetch `gz-zh.ch` in tests
- `crawl.py` does not inspect `lizenz` and does not truncate `beschreibung`
- No Parallel-Fetch
- Do not add `follow` to `gz-zh-standorte.yml` or `beispiel-stadt`
- zsh: do not paste `# comments` on the same line as a command
- Run tests from repo root: `uv run --project core pytest …`
- Work on branch `feat/gz-zh-follow-beschreibung`
- Commits: no `.cursor/`, `node_modules/`, or generated `data/`

## File map

| Path | Responsibility |
|------|----------------|
| `core/schemas/quelle.json` | Optional `follow` object; forbidden on non-crawl |
| `core/src/chreisplus/register/models.py` | `CrawlFollow`; `Source.follow` |
| `core/src/chreisplus/register/loader.py` | Load `follow` |
| `core/src/chreisplus/adapters/crawl.py` | `::html`, exclude, `_apply_follow` |
| `core/tests/register/test_loader.py` | Schema/loader cases |
| `core/tests/adapters/test_crawl.py` | `::html` and follow units |
| `instance-zuerich/quellen/gz-zh.yml` | Live follow + mapping |
| `core/tests/test_zuerich_gz_quellen_load.py` | Live YAML contract |
| `core/fixtures/gz-zh-listing.json` | `file:` data-links that keep `/gz-<slug>/` |
| `core/fixtures/gz-oerlikon/angebote/yoga.html` | Yoga detail fixture |
| `core/fixtures/gz-affoltern/angebote/spieltreff.html` | Spieltreff detail fixture |
| `core/tests/test_e2e_gz_zh.py` | Offline e2e including `beschreibung` |

---

### Task 1: Register schema — `follow`

**Files:**
- Modify: `core/schemas/quelle.json` (`properties.follow` and non-crawl `else`)
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Modify: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: `validate_quelle`, `load_quelle_file`, existing `CRAWL` / `MIN` fixtures in `test_loader.py`
- Produces: `CrawlFollow(url_field: str, selectors: dict[str, str], exclude: tuple[str, ...], required: bool)` and `Source.follow: CrawlFollow | None = None`

- [ ] **Step 1: Write the failing register tests**

Append to `core/tests/register/test_loader.py`:

```python
FOLLOW = (
    CRAWL
    + """
follow:
  url: url
  selectors:
    detail: ".partial::html"
  exclude:
    - .social-bookmark-icons
  required: false
"""
)


def test_loads_crawl_follow(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(FOLLOW, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.follow is not None
    assert source.follow.url_field == "url"
    assert source.follow.selectors == {"detail": ".partial::html"}
    assert source.follow.exclude == (".social-bookmark-icons",)
    assert source.follow.required is False


def test_follow_exclude_defaults_to_empty(tmp_path: Path):
    extra = """
follow:
  url: url
  selectors:
    detail: ".partial::html"
  required: false
"""
    path = tmp_path / "source.yml"
    path.write_text(CRAWL + extra, encoding="utf-8")
    assert load_quelle_file(path).follow.exclude == ()


def test_non_crawl_source_rejects_follow():
    raw = yaml.safe_load(MIN)
    raw["follow"] = {
        "url": "url",
        "selectors": {"detail": ".partial::html"},
        "required": False,
    }
    assert validate_quelle(raw)


def test_follow_requires_url_selectors_and_required():
    raw = yaml.safe_load(FOLLOW)
    del raw["follow"]["required"]
    assert validate_quelle(raw)


def test_follow_selectors_must_not_be_empty():
    raw = yaml.safe_load(FOLLOW)
    raw["follow"]["selectors"] = {}
    assert validate_quelle(raw)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/register/test_loader.py::test_loads_crawl_follow tests/register/test_loader.py::test_follow_exclude_defaults_to_empty tests/register/test_loader.py::test_non_crawl_source_rejects_follow tests/register/test_loader.py::test_follow_requires_url_selectors_and_required tests/register/test_loader.py::test_follow_selectors_must_not_be_empty -v`

Expected: FAIL (`follow` additional property / `source.follow` missing)

- [ ] **Step 3: Add schema, model, and loader**

In `core/schemas/quelle.json`, add this property next to `enrichments`:

```json
    "follow": {
      "type": "object",
      "additionalProperties": false,
      "required": ["url", "selectors", "required"],
      "properties": {
        "url": {"type": "string", "minLength": 1},
        "selectors": {
          "type": "object",
          "minProperties": 1,
          "additionalProperties": {"type": "string", "minLength": 1}
        },
        "exclude": {
          "type": "array",
          "items": {"type": "string", "minLength": 1}
        },
        "required": {
          "type": "boolean",
          "description": "Aggregate guard, not a per-record flag. true fails the whole source before any upsert when at least one primary record has a usable follow URL and zero follow pages were successfully read. Individual missing URLs or fetch failures stay non-fatal warnings. false keeps the listing even when every follow fetch fails."
        }
      }
    },
```

In the non-crawl `else.properties` object, add `"follow": false` beside `"enrichments": false`.

In `core/src/chreisplus/register/models.py`, after `CrawlEnrichment`:

```python
@dataclass(frozen=True)
class CrawlFollow:
    """Declarative per-record fetch of each listing URL.

    ``required`` is an aggregate guard, not a per-record flag: it fails the
    whole source before any upsert when at least one primary record has a
    usable follow URL and zero follow pages were successfully read.
    Individual missing URLs or fetch failures stay non-fatal warnings.
    """

    url_field: str
    selectors: dict[str, str]
    exclude: tuple[str, ...]
    required: bool
```

On `Source`, after `enrichments`, add:

```python
    follow: CrawlFollow | None = None
```

Keep the default so existing `Source(...)` keyword constructors stay valid.

In `core/src/chreisplus/register/loader.py`, import `CrawlFollow` and add:

```python
def _load_follow(raw: dict) -> CrawlFollow | None:
    item = raw.get("follow")
    if item is None:
        return None
    return CrawlFollow(
        url_field=item["url"],
        selectors=dict(item["selectors"]),
        exclude=tuple(item.get("exclude") or ()),
        required=item["required"],
    )
```

Pass `follow=_load_follow(raw)` into `Source(...)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/register/test_loader.py -v`

Expected: PASS (entire file)

- [ ] **Step 5: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
Add crawl follow source contract.

EOF
)"
```

---

### Task 2: Crawl selector suffix `::html`

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py` (`_extract_field`)
- Modify: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Consumes: existing `_extract_field(node, spec, page_url) -> str | None`
- Produces: `::html` returns stripped inner HTML of the first match; `::html` combined with `::attr(` raises `ValueError(f"invalid selector {spec!r}")`; text selectors still collapse whitespace

- [ ] **Step 1: Write the failing `::html` tests**

Append to `core/tests/adapters/test_crawl.py`:

```python
def test_html_suffix_returns_inner_markup(tmp_path: Path):
    html = (
        b"<article class='grid-item'>"
        b"<div class='partial'><p>gratis</p></div>"
        b"</article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial::html"})
    assert fetch(src, tmp_path) == [{"detail": "<p>gratis</p>"}]


def test_text_selector_still_collapses_inner_text(tmp_path: Path):
    html = (
        b"<article class='grid-item'>"
        b"<div class='partial'><p>gratis</p></div>"
        b"</article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial"})
    assert fetch(src, tmp_path) == [{"detail": "gratis"}]


def test_html_and_attr_suffix_together_raise(tmp_path: Path):
    html = b"<article class='grid-item'><div class='partial'></div></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial::html::attr(id)"})
    with pytest.raises(ValueError, match="invalid selector"):
        fetch(src, tmp_path)


def test_html_suffix_missing_node_is_none(tmp_path: Path):
    html = b"<article class='grid-item'><h2>A</h2></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial::html", "title": "h2"})
    assert fetch(src, tmp_path) == [{"detail": None, "title": "A"}]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_crawl.py::test_html_suffix_returns_inner_markup tests/adapters/test_crawl.py::test_text_selector_still_collapses_inner_text tests/adapters/test_crawl.py::test_html_and_attr_suffix_together_raise tests/adapters/test_crawl.py::test_html_suffix_missing_node_is_none -v`

Expected: FAIL (`invalid selector` not raised / inner HTML not returned; text test should still PASS)

- [ ] **Step 3: Implement `::html` in `_extract_field`**

In `core/src/chreisplus/adapters/crawl.py`, next to `_ATTR`:

```python
_HTML = re.compile(r"^(.*)::html\s*$")
```

Add:

```python
def _inner_html(node: Any) -> str:
    parts: list[str] = []
    child = node.child
    while child is not None:
        parts.append(child.html or "")
        child = child.next
    return "".join(parts)
```

Replace `_extract_field` with:

```python
def _extract_field(node: Any, spec: str, page_url: str) -> str | None:
    stripped = spec.strip()
    if "::html" in stripped and "::attr(" in stripped:
        raise ValueError(f"invalid selector {spec!r}")
    html_match = _HTML.fullmatch(stripped)
    if html_match:
        css = html_match.group(1).strip()
        if css:
            try:
                found = node.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {spec!r}") from exc
            if not found:
                return None
            target = found[0]
        else:
            target = node
        value = _inner_html(target).strip()
        return value or None
    match = _ATTR.fullmatch(stripped)
    if match:
        css, attr = match.group(1).strip(), match.group(2)
        if css:
            try:
                found = node.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {spec!r}") from exc
            if not found:
                return None
            attr_node = found[0]
        else:
            attr_node = node
        raw = attr_node.attributes.get(attr.lower()) or attr_node.attributes.get(attr)
        if raw is None:
            return None
        value = str(raw).strip()
        if attr.lower() in {"href", "src", "data-link"}:
            return urljoin(page_url, value)
        return value
    try:
        found = node.css(stripped)
    except Exception as exc:
        raise ValueError(f"invalid selector {spec!r}") from exc
    if not found:
        return None
    text = found[0].text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/adapters/test_crawl.py -v`

Expected: PASS (entire file)

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py
git commit -m "$(cat <<'EOF'
Extract inner HTML via crawl ::html selectors.

EOF
)"
```

---

### Task 3: Apply `follow` in the crawl adapter

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py` (`fetch_batch`, `_apply_follow`)
- Modify: `core/tests/adapters/test_crawl.py`
- Modify: `core/src/chreisplus/register/models.py` only if Task 1 `CrawlFollow` import is needed here (import from models, do not duplicate)

**Interfaces:**
- Consumes: `Source.follow: CrawlFollow | None`, `get_payload`, `_extract_field`, `_join_key`, `upsert_key`
- Produces: `_apply_follow(...) -> list[RecordIssue]` with kinds `follow_missing`, `follow_failed`, `follow_conflict`; `ValueError("required follow fetched zero pages")` when `required` and at least one usable URL and zero successful reads

- [ ] **Step 1: Write the failing follow tests**

Add import in `core/tests/adapters/test_crawl.py`:

```python
from chreisplus.register.models import CrawlEnrichment, CrawlFollow, Source
```

Append (keep using `_src`):

```python
def _follow(
    *,
    required: bool = False,
    url_field: str = "url",
    exclude: tuple[str, ...] = (".social-bookmark-icons",),
) -> CrawlFollow:
    return CrawlFollow(
        url_field=url_field,
        selectors={"detail": ".partial::html"},
        exclude=exclude,
        required=required,
    )


def test_follow_fills_inner_html_and_drops_excluded_nodes(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'>"
        "<p>gratis</p>"
        "<div class='social-bookmark-icons'>Facebook</div>"
        "<p>Im Sprach-Café üben.</p>"
        "</div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert "<p>gratis</p>" in batch.records[0]["detail"]
    assert "Im Sprach-Café üben." in batch.records[0]["detail"]
    assert "Facebook" not in batch.records[0]["detail"]
    assert batch.issues == []


def test_follow_missing_url_warns(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item'><h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["detail"] is None
    assert [issue.kind for issue in batch.issues] == ["follow_missing"]
    assert batch.issues[0].external_id is None
    assert batch.issues[0].fields == ("detail",)
    assert batch.issues[0].message == "no follow url on the primary record"


def test_follow_failed_fetch_warns_and_keeps_listing_fields(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert batch.records[0]["detail"] is None
    assert [issue.kind for issue in batch.issues] == ["follow_failed"]
    assert batch.issues[0].external_id == "prog:file:missing.html"
    assert batch.issues[0].message == "follow page could not be fetched"


def test_required_follow_with_zero_successful_fetches_raises(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    with pytest.raises(ValueError, match="required follow fetched zero pages"):
        fetch_batch(src, tmp_path)


def test_optional_follow_with_zero_successful_fetches_stays_ok(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=False),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert [issue.kind for issue in batch.issues] == ["follow_failed"]


def test_follow_conflict_keeps_primary_value(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2><div class='detail'>listing</div></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>detail-page</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "detail": ".detail",
        },
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["detail"] == "listing"
    assert [issue.kind for issue in batch.issues] == ["follow_conflict"]
    assert batch.issues[0].message == "follow values conflict with the primary record"


def test_required_follow_does_not_fail_when_no_record_has_url(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item'><h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    batch = fetch_batch(src, tmp_path)
    assert [issue.kind for issue in batch.issues] == ["follow_missing"]
```

`_src` already spreads `**kwargs` into `Source`, so `follow=` works once Task 1 landed.

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_crawl.py::test_follow_fills_inner_html_and_drops_excluded_nodes tests/adapters/test_crawl.py::test_follow_missing_url_warns tests/adapters/test_crawl.py::test_follow_failed_fetch_warns_and_keeps_listing_fields tests/adapters/test_crawl.py::test_required_follow_with_zero_successful_fetches_raises tests/adapters/test_crawl.py::test_optional_follow_with_zero_successful_fetches_stays_ok tests/adapters/test_crawl.py::test_follow_conflict_keeps_primary_value tests/adapters/test_crawl.py::test_required_follow_does_not_fail_when_no_record_has_url -v`

Expected: FAIL (`TypeError` unexpected `follow` if Task 1 missing, otherwise records lack `detail` / no issues)

- [ ] **Step 3: Implement `_apply_follow`**

Import `CrawlFollow` in `crawl.py`.

Extend `fetch_batch`:

```python
    records = _fetch_primary(source, fixtures_dir, http)
    issues: list[RecordIssue] = []
    for enrichment in source.enrichments:
        issues.extend(
            _apply_enrichment(
                records,
                enrichment,
                fixtures_dir,
                http,
                source_id=source.id,
                external_id_path=source.external_id_path,
            )
        )
    if source.follow is not None:
        issues.extend(
            _apply_follow(
                records,
                source.follow,
                fixtures_dir,
                http,
                source_id=source.id,
                external_id_path=source.external_id_path,
            )
        )
    return AdapterBatch(records=records, issues=issues)
```

Add:

```python
def _external_id(
    record: dict[str, Any], source_id: str, external_id_path: str
) -> str | None:
    raw_external_id = get_by_dotted_path(record, external_id_path)
    if raw_external_id is None:
        return None
    text = str(raw_external_id).strip()
    return upsert_key(source_id, text) if text else None


def _apply_exclude(tree: HTMLParser, exclude: tuple[str, ...]) -> None:
    for spec in exclude:
        try:
            found = tree.css(spec)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        for node in found:
            node.decompose()


def _apply_follow(
    records: list[dict[str, Any]],
    follow: CrawlFollow,
    fixtures_dir: Path,
    http: HttpConfig | None,
    *,
    source_id: str,
    external_id_path: str,
) -> list[RecordIssue]:
    probe = HTMLParser(b"<html></html>")
    _apply_exclude(probe, follow.exclude)
    for spec in follow.selectors.values():
        _extract_field(probe, spec, "")

    issues: list[RecordIssue] = []
    fetched = 0
    had_url = False
    selector_keys = tuple(follow.selectors)
    for record in records:
        follow_url = _join_key(record.get(follow.url_field))
        external_id = _external_id(record, source_id, external_id_path)
        if follow_url is None:
            issues.append(
                RecordIssue(
                    kind="follow_missing",
                    severity="warn",
                    external_id=external_id,
                    fields=selector_keys,
                    message="no follow url on the primary record",
                )
            )
            continue
        had_url = True
        try:
            html = get_payload(follow_url, fixtures_dir, http)
        except (OSError, PermissionError, TimeoutError, ValueError):
            issues.append(
                RecordIssue(
                    kind="follow_failed",
                    severity="warn",
                    external_id=external_id,
                    fields=selector_keys,
                    message="follow page could not be fetched",
                )
            )
            continue
        fetched += 1
        tree = HTMLParser(html)
        _apply_exclude(tree, follow.exclude)
        extracted = {
            key: _extract_field(tree, spec, follow_url)
            for key, spec in follow.selectors.items()
        }
        conflicting: list[str] = []
        for field, value in extracted.items():
            if record.get(field) is None:
                record[field] = value
            elif value is not None and record[field] != value:
                conflicting.append(field)
        if conflicting:
            issues.append(
                RecordIssue(
                    kind="follow_conflict",
                    severity="warn",
                    external_id=external_id,
                    fields=tuple(conflicting),
                    message="follow values conflict with the primary record",
                )
            )
    if follow.required and had_url and fetched == 0:
        raise ValueError("required follow fetched zero pages")
    return issues
```

Do not catch `ValueError` from `_extract_field` / `_apply_exclude` after a successful fetch — those stay configuration failures. The `except ValueError` on `get_payload` only covers unsupported URL schemes from `files.get_payload`.

Refactor `_apply_enrichment` to use `_external_id` only if that is a tiny extract of the existing block; otherwise leave enrichment as-is (YAGNI).

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/adapters/test_crawl.py -v`

Expected: PASS

If `data-link='file:detail.html'` does not urljoin to `file:detail.html`, assert the actual joined URL in the test setup. `urljoin('file:listing.html', 'file:detail.html')` must remain `file:detail.html`. Confirm with:

Run: `uv run --project core python -c "from urllib.parse import urljoin; print(urljoin('file:listing.html','file:detail.html'))"`

Expected: `file:detail.html`

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py
git commit -m "$(cat <<'EOF'
Follow each crawl record URL and merge extracted fields.

EOF
)"
```

---

### Task 4: Wire GZ Aktivitäten and prove offline e2e

**Files:**
- Modify: `instance-zuerich/quellen/gz-zh.yml`
- Modify: `core/tests/test_zuerich_gz_quellen_load.py`
- Modify: `core/fixtures/gz-zh-listing.json`
- Create: `core/fixtures/gz-oerlikon/angebote/yoga.html`
- Create: `core/fixtures/gz-affoltern/angebote/spieltreff.html`
- Modify: `core/tests/test_e2e_gz_zh.py`

**Interfaces:**
- Consumes: `CrawlFollow` from Tasks 1–3; `html_text` already maps a string `beschreibung` to `{de: ...}` in `normalize`
- Produces: live YAML follow contract; e2e `beschreibung.de` contains `gratis` and the prose, not `Facebook`; `treffpunkt_id` still `tp_gz-oerlikon` / `tp_gz-affoltern`

- [ ] **Step 1: Write the failing GZ loader and e2e assertions**

Append to `test_gz_quellen_load` in `core/tests/test_zuerich_gz_quellen_load.py` after the existing aktivitaet asserts:

```python
    assert aktivitaet.follow is not None
    assert aktivitaet.follow.url_field == "url"
    assert aktivitaet.follow.selectors == {"detail": ".partial::html"}
    assert aktivitaet.follow.exclude == (".social-bookmark-icons",)
    assert aktivitaet.follow.required is False
    assert aktivitaet.mapping["beschreibung"] == {
        "path": "detail",
        "transform": "html_text",
    }
    assert treffpunkt.follow is None
```

In `core/tests/test_e2e_gz_zh.py`, extend `AKTIVITAET_QUELLE` mapping and add follow:

```yaml
mapping:
  titel: title
  weblokalisierung: url
  kategorien: sparten
  beschreibung:
    path: detail
    transform: html_text
follow:
  url: url
  selectors:
    detail: ".partial::html"
  exclude:
    - .social-bookmark-icons
  required: false
```

In `test_offline_gz_sources_write_linked_valid_entities_idempotently`, after the Yoga/Spieltreff `treffpunkt_id` asserts:

```python
    yoga = aktivitaeten_by_title["Yoga"]
    assert yoga["beschreibung"]["de"].splitlines()[0] == "Kosten"
    assert "gratis" in yoga["beschreibung"]["de"]
    assert "ohne Anmeldung" in yoga["beschreibung"]["de"]
    assert "Im Sprach-Café üben." in yoga["beschreibung"]["de"]
    assert "Facebook" not in yoga["beschreibung"]["de"]
    spiel = aktivitaeten_by_title["Spieltreff"]
    assert "5 Franken" in spiel["beschreibung"]["de"]
    assert "Facebook" not in spiel["beschreibung"]["de"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py -v`

Expected: FAIL (`follow is None` / `beschreibung` missing)

- [ ] **Step 3: Add YAML, listing links, and detail fixtures**

`instance-zuerich/quellen/gz-zh.yml` — add under `mapping`:

```yaml
  beschreibung:
    path: detail
    transform: html_text
```

Add before `lizenz`:

```yaml
follow:
  url: url
  selectors:
    detail: ".partial::html"
  exclude:
    - .social-bookmark-icons
  required: false
```

Replace `data-link` values in `core/fixtures/gz-zh-listing.json` with `file:gz-oerlikon/angebote/yoga.html` and `file:gz-affoltern/angebote/spieltreff.html`. Keep titles and termine tables unchanged so `treffpunkt_id` still comes from the `file:` path segment `gz-oerlikon` / `gz-affoltern`.

Create `core/fixtures/gz-oerlikon/angebote/yoga.html`:

```html
<div class="partial">
  <h3>Daten</h3>
  <p>Mo: 10:00-11:00 Uhr</p>
  <h3>Ort</h3>
  <p>Gubelstrasse 10<br>8050 Zürich</p>
  <h3>Kosten</h3>
  <p>gratis</p>
  <h3>Anmeldung</h3>
  <p>ohne Anmeldung</p>
  <p>Im Sprach-Café üben.</p>
  <div class="social-bookmark-icons"><a>Facebook</a></div>
</div>
```

Create `core/fixtures/gz-affoltern/angebote/spieltreff.html`:

```html
<div class="partial">
  <h3>Kosten</h3>
  <p>5 Franken</p>
  <h3>Anmeldung</h3>
  <p>ohne Anmeldung</p>
  <p>Offener Treff zum Spielen.</p>
  <div class="social-bookmark-icons"><a>Facebook</a></div>
</div>
```

`h3` is not a `html_text` block tag. Put `Kosten` in a `<p>` or `<div>` if the e2e assertion `splitlines()[0] == "Kosten"` fails. Preferred fixture that matches `html_text` (`p`/`div` boundaries):

```html
<div class="partial">
  <div>Kosten</div>
  <p>gratis</p>
  <div>Anmeldung</div>
  <p>ohne Anmeldung</p>
  <p>Im Sprach-Café üben.</p>
  <div class="social-bookmark-icons"><a>Facebook</a></div>
</div>
```

Then e2e can assert `"Kosten" in yoga["beschreibung"]["de"]` as first meaningful line via:

```python
    lines = [line for line in yoga["beschreibung"]["de"].splitlines() if line]
    assert lines[0] == "Kosten"
```

Use that assertion (not a raw `splitlines()[0]` that might be empty).

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py tests/adapters/test_crawl.py tests/register/test_loader.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/gz-zh.yml core/tests/test_zuerich_gz_quellen_load.py core/fixtures/gz-zh-listing.json core/fixtures/gz-oerlikon/angebote/yoga.html core/fixtures/gz-affoltern/angebote/spieltreff.html core/tests/test_e2e_gz_zh.py
git commit -m "$(cat <<'EOF'
Map GZ activity detail pages into beschreibung.

EOF
)"
```

---

## Spec coverage

| Spec section | Task |
|---|---|
| §5 YAML `follow` + schema else-sperre | 1 |
| §6 `::html` | 2 |
| §4/§7 fetch order, issues, required guard | 3 |
| §8 exclude share links | 3 + 4 |
| §9 GZ YAML + e2e + idempotenz | 4 |
| Nicht-Ziele: no standorte follow, no web, no live gz-zh.ch | 4 + constraints |
