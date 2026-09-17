# GZ Activity Detail Images Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import one locally stored detail-page image per GZ Aktivität via crawl `follow` plus a new `http_images` media type, without re-downloading files already on disk.

**Architecture:** Follow extracts `img.lozad::attr(data-src)` onto the adapter record. The runner then runs `prepare_http_images`, which GETs only unknown URLs, stages files under `data/bilder/{source.id}/`, and injects `_media.bilder` before mapping. Incremental follow skip is gated by a new `selectors_hash` on fingerprint rows so adding the `image` selector backfills once.

**Tech Stack:** Python 3.13, selectolax, existing `get_payload` HTTP/`file:` layer, pytest via `cd core && uv run pytest`, JSON Schema draft 2020-12 in `core/schemas/quelle.json`.

## Global Constraints

- No live fetches of `gz-zh.ch` in CI (`file:` and HTTP mocks only).
- Crawl writes no files and does not import `instance-zuerich`.
- Do not touch `core/web/` (`entityMediaUrl` stays local `/bilder/`).
- Do not change `gz-zh-standorte` or add `http_images` to `beispiel-stadt`.
- One image per record (`limit: 1`); `bild_herkunft: quelle`; source `bildrechte: urheberrecht-vorbehalten`.
- No ETag/304, no parallel fetch, no second rate limit.
- Image GETs are not wrapped in `MEDIA_TIMEOUT_S = 60`; ZIP zero-selection hold does not apply to `http_images`.
- Tests: `cd core && uv run pytest …` (never from repo root unless the command says so).

## File map

| File | Responsibility |
|---|---|
| `core/schemas/quelle.json` | `media` `oneOf` zip vs `http_images` |
| `core/src/chreisplus/register/models.py` | `HttpImagesLimits`, `HttpImagesMediaConfig`; `Source.media` union |
| `core/src/chreisplus/register/loader.py` | Branch `_load_media` on `type` |
| `core/src/chreisplus/adapters/crawl.py` | urljoin `data-src`; `follow_selectors_hash` |
| `core/src/chreisplus/media/http_images.py` | Prepare/reuse/stage HTTP images |
| `core/src/chreisplus/media/__init__.py` | Export `prepare_http_images` |
| `core/src/chreisplus/runner.py` | Filter priors by hash; dispatch HTTP media; skip ZIP hold |
| `instance-zuerich/quellen/gz-zh.yml` | Follow `image`, mapping, media, `bildrechte` |
| Tests + GZ fixtures | Schema, crawl, media, runner, e2e |

ZIP `MediaConfig` / `MediaLimits` stay as they are so `test_zip_images.py` does not churn. HTTP is a second dataclass. `Source.media` is `MediaConfig \| HttpImagesMediaConfig \| None`.

---

### Task 1: `http_images` schema, models, loader

**Files:**
- Modify: `core/schemas/quelle.json` (`media` property)
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Test: `core/tests/register/test_loader.py`
- Test: `core/tests/test_zuerich_gz_quellen_load.py` (asserts stay ZIP-free until Task 6)

**Interfaces:**
- Consumes: existing ZIP `MediaConfig` / `MediaLimits`
- Produces: `HttpImagesLimits(max_file_bytes: int, max_entries: int, max_total_bytes: int)`, `HttpImagesMediaConfig(type: str, url_path: str, limit: int, bild_herkunft: str, limits: HttpImagesLimits)`, `Source.media: MediaConfig | HttpImagesMediaConfig | None`, `_load_media(raw: dict) -> MediaConfig | HttpImagesMediaConfig | None`

- [ ] **Step 1: Write the failing loader tests**

Append to `core/tests/register/test_loader.py` (keep `GEOJSON_MEDIA_YML` working):

```python
HTTP_IMAGES_YML = """
id: crawl-img
name: Crawl Img
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:list.html
frequenz: taeglich
entitaet: aktivitaet
external_id: url
item_selector: article
selectors:
  title: h2
  url: a::attr(href)
mapping:
  titel: title
  bilder:
    path: _media.bilder
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""


def test_loads_http_images_media(tmp_path: Path):
    from chreisplus.register.models import HttpImagesMediaConfig

    path = tmp_path / "crawl.yml"
    path.write_text(HTTP_IMAGES_YML, encoding="utf-8")
    source = load_quelle_file(path)
    assert isinstance(source.media, HttpImagesMediaConfig)
    assert source.media.type == "http_images"
    assert source.media.url_path == "image"
    assert source.media.limit == 1
    assert source.media.bild_herkunft == "quelle"
    assert source.media.limits.max_file_bytes == 10485760
    assert source.media.limits.max_entries == 4000
    assert source.media.limits.max_total_bytes == 209715200


def test_http_images_rejects_zip_keys():
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    raw["media"]["url"] = "file:images.zip"
    assert validate_quelle(raw)


def test_zip_images_rejects_http_keys():
    raw = yaml.safe_load(GEOJSON_MEDIA_YML)
    raw["media"]["url_path"] = "image"
    assert validate_quelle(raw)


def test_http_images_requires_url_path_and_positive_limits():
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    del raw["media"]["url_path"]
    assert validate_quelle(raw)
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    raw["media"]["limits"]["max_entries"] = 0
    assert validate_quelle(raw)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/register/test_loader.py::test_loads_http_images_media tests/register/test_loader.py::test_http_images_rejects_zip_keys tests/register/test_loader.py::test_zip_images_rejects_http_keys tests/register/test_loader.py::test_http_images_requires_url_path_and_positive_limits -v`

Expected: FAIL (`HttpImagesMediaConfig` missing and/or schema still ZIP-only).

- [ ] **Step 3: Schema + models + loader**

In `core/schemas/quelle.json`, replace the `media` property with:

```json
"media": {
  "oneOf": [
    {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "type",
        "url",
        "record_key",
        "path_regex",
        "limit",
        "bild_herkunft",
        "source_url",
        "limits"
      ],
      "properties": {
        "type": {"const": "zip_images"},
        "url": {"type": "string"},
        "record_key": {"type": "string"},
        "path_regex": {"type": "string"},
        "limit": {"type": "integer", "minimum": 1},
        "bild_herkunft": {"type": "string"},
        "source_url": {"type": "string"},
        "limits": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "max_archive_bytes",
            "max_entries",
            "max_file_bytes",
            "max_total_uncompressed_bytes"
          ],
          "properties": {
            "max_archive_bytes": {"type": "integer", "minimum": 1},
            "max_entries": {"type": "integer", "minimum": 1},
            "max_file_bytes": {"type": "integer", "minimum": 1},
            "max_total_uncompressed_bytes": {"type": "integer", "minimum": 1}
          }
        }
      }
    },
    {
      "type": "object",
      "additionalProperties": false,
      "required": ["type", "url_path", "limit", "bild_herkunft", "limits"],
      "properties": {
        "type": {"const": "http_images"},
        "url_path": {"type": "string", "minLength": 1},
        "limit": {"type": "integer", "minimum": 1},
        "bild_herkunft": {"type": "string"},
        "limits": {
          "type": "object",
          "additionalProperties": false,
          "required": ["max_file_bytes", "max_entries", "max_total_bytes"],
          "properties": {
            "max_file_bytes": {"type": "integer", "minimum": 1},
            "max_entries": {"type": "integer", "minimum": 1},
            "max_total_bytes": {"type": "integer", "minimum": 1}
          }
        }
      }
    }
  ]
}
```

In `models.py`, after `MediaConfig`, add:

```python
@dataclass(frozen=True)
class HttpImagesLimits:
    max_file_bytes: int
    max_entries: int
    max_total_bytes: int


@dataclass(frozen=True)
class HttpImagesMediaConfig:
    type: str
    url_path: str
    limit: int
    bild_herkunft: str
    limits: HttpImagesLimits
```

Change `Source.media` to `MediaConfig | HttpImagesMediaConfig | None = None`.

Replace `_load_media` in `loader.py`:

```python
def _load_media(raw: dict) -> MediaConfig | HttpImagesMediaConfig | None:
    value = raw.get("media")
    if value is None:
        return None
    if value["type"] == "http_images":
        limits_raw = value["limits"]
        for field in ("max_file_bytes", "max_entries", "max_total_bytes"):
            if limits_raw[field] < 1:
                raise ValueError(f"{field} must be greater than or equal to 1")
        return HttpImagesMediaConfig(
            type=value["type"],
            url_path=value["url_path"],
            limit=value["limit"],
            bild_herkunft=value["bild_herkunft"],
            limits=HttpImagesLimits(**limits_raw),
        )
    pattern = re.compile(value["path_regex"])
    if "key" not in pattern.groupindex:
        raise ValueError("media path_regex must define named group 'key'")
    limits_raw = value["limits"]
    for field in (
        "max_archive_bytes",
        "max_entries",
        "max_file_bytes",
        "max_total_uncompressed_bytes",
    ):
        if limits_raw[field] < 1:
            raise ValueError(f"{field} must be greater than or equal to 1")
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

Import `HttpImagesLimits` and `HttpImagesMediaConfig` in `loader.py`.

Narrow ZIP usage in `zip_images.py` `prepare_zip_images` so a union `source.media` type-checks:

```python
media = source.media
if not isinstance(media, MediaConfig) or media.type != "zip_images":
    raise ValueError("source must define zip_images media")
```

(`MediaConfig` remains the ZIP dataclass.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/register/test_loader.py tests/media/test_zip_images.py tests/test_zuerich_opendata_quellen_load.py -q`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/schemas/quelle.json \
  core/src/chreisplus/register/models.py \
  core/src/chreisplus/register/loader.py \
  core/src/chreisplus/media/zip_images.py \
  core/tests/register/test_loader.py
git commit -m "$(cat <<'EOF'
feat: accept http_images media in the Quelle schema

Add a second media variant so crawl sources can name a per-record image URL without borrowing ZIP archive fields.
EOF
)"
```

---

### Task 2: urljoin `data-src` and extract follow `image`

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py` (`_extract_field` attr join set)
- Test: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Consumes: `_extract_field(node, spec, page_url) -> str | None`
- Produces: `data-src` joined like `src` / `href` / `data-link`; follow can fill `image`

- [ ] **Step 1: Write the failing tests**

Add to `core/tests/adapters/test_crawl.py`:

```python
def test_relative_data_src_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = (
        b"<article class='grid-item'>"
        b"<img class='lozad' data-src='/app/uploads/a-1190x1190.jpg'>"
        b"</article>"
    )
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(
        url="https://gz-zh.ch/gz-heuried/angebote/x/",
        selectors={"image": "img.lozad::attr(data-src)"},
    )
    rows = fetch(src, tmp_path)
    assert rows[0]["image"] == "https://gz-zh.ch/app/uploads/a-1190x1190.jpg"


def test_follow_extracts_lozad_image_not_logo(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<img class='img-fluid' src='https://gz-zh.ch/logo.svg' alt='logo'>"
        "<img class='img-fluid w-100 lozad' src='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' "
        "data-src='/app/uploads/yoga-1190x1190.jpg'>"
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=CrawlFollow(
            url_field="url",
            selectors={
                "detail": ".partial::html",
                "image": "img.lozad::attr(data-src)",
            },
            exclude=(".social-bookmark-icons",),
            required=False,
        ),
    )
    batch = fetch_batch(src, tmp_path)
    from urllib.parse import urljoin

    assert batch.records[0]["image"] == urljoin(
        "file:detail.html", "/app/uploads/yoga-1190x1190.jpg"
    )
    assert "logo.svg" not in (batch.records[0]["image"] or "")
    assert batch.records[0]["detail"] is not None
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/adapters/test_crawl.py::test_relative_data_src_resolved tests/adapters/test_crawl.py::test_follow_extracts_lozad_image_not_logo -v`

Expected: FAIL (`data-src` not joined; image is the raw relative path or None).

- [ ] **Step 3: Join `data-src`**

In `crawl.py` `_extract_field`, change:

```python
        if attr.lower() in {"href", "src", "data-link"}:
            return urljoin(page_url, value)
```

to:

```python
        if attr.lower() in {"href", "src", "data-link", "data-src"}:
            return urljoin(page_url, value)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/adapters/test_crawl.py -q`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py core/tests/adapters/test_crawl.py
git commit -m "$(cat <<'EOF'
feat: resolve crawl data-src attributes against the page URL

Lazy-loaded GZ images live in data-src; joining them the same way as src gives follow an absolute URL to download.
EOF
)"
```

---

### Task 3: `selectors_hash` so new follow keys re-fetch once

**Files:**
- Modify: `core/src/chreisplus/adapters/crawl.py` (add `follow_selectors_hash`)
- Modify: `core/src/chreisplus/runner.py` (filter priors; persist hash)
- Test: `core/tests/test_runner.py`
- Test: `core/tests/adapters/test_crawl.py` (hash stability optional)

**Interfaces:**
- Consumes: `CrawlFollow.selectors`, `CrawlFollow.exclude`
- Produces: `follow_selectors_hash(follow: CrawlFollow) -> str` (SHA-256 hex of canonical JSON `{"exclude": [...], "selectors": {...}}` with `sort_keys=True`, `separators=(",", ":")`, `ensure_ascii=False`). Runner skip priors only when `row.get("selectors_hash") == follow_selectors_hash(source.follow)`. Successful follow writes that hash onto the fingerprint row.

- [ ] **Step 1: Write the failing tests**

Add a unit next to `listing_fingerprint` tests if present; otherwise in `test_crawl.py`:

```python
def test_follow_selectors_hash_changes_when_image_selector_added():
    from chreisplus.adapters.crawl import follow_selectors_hash

    base = CrawlFollow(
        url_field="url",
        selectors={"detail": ".partial::html"},
        exclude=(".social-bookmark-icons",),
        required=False,
    )
    with_image = CrawlFollow(
        url_field="url",
        selectors={
            "detail": ".partial::html",
            "image": "img.lozad::attr(data-src)",
        },
        exclude=(".social-bookmark-icons",),
        required=False,
    )
    assert follow_selectors_hash(base) != follow_selectors_hash(with_image)
    assert follow_selectors_hash(base) == follow_selectors_hash(base)
```

In `test_runner.py`, after `test_follow_second_run_skips_detail_and_keeps_beschreibung`:

```python
def test_follow_without_selectors_hash_refetches_once(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    path = instance / "state" / "follow_fingerprints.json"
    state = json.loads(path.read_text(encoding="utf-8"))
    row = state["prog"][yoga["external_id"]]
    row.pop("selectors_hash", None)
    path.write_text(json.dumps(state), encoding="utf-8")
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>after-hash</p></div>",
        encoding="utf-8",
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    later = _prog_yoga(instance)
    assert "after-hash" in later["beschreibung"]["de"]
    saved = json.loads(path.read_text(encoding="utf-8"))
    assert "selectors_hash" in saved["prog"][later["external_id"]]


def test_follow_second_run_writes_selectors_hash(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    state = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert isinstance(state["prog"][yoga["external_id"]]["selectors_hash"], str)
    assert len(state["prog"][yoga["external_id"]]["selectors_hash"]) == 64
```

Also tighten `test_follow_second_run_skips_detail_and_keeps_beschreibung`: after the first run, deleting `detail.html` still succeeds (hash present → skip). That test must keep passing.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/adapters/test_crawl.py::test_follow_selectors_hash_changes_when_image_selector_added tests/test_runner.py::test_follow_without_selectors_hash_refetches_once tests/test_runner.py::test_follow_second_run_writes_selectors_hash -v`

Expected: FAIL (`follow_selectors_hash` missing; fingerprint rows have no hash).

- [ ] **Step 3: Implement hash + runner filter**

In `crawl.py` next to `listing_fingerprint`:

```python
def follow_selectors_hash(follow: CrawlFollow) -> str:
    payload = {"exclude": list(follow.exclude), "selectors": follow.selectors}
    blob = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()
```

In `runner.py`, import `follow_selectors_hash`. When building `follow_prior`:

```python
        config_hash = follow_selectors_hash(source.follow)
        follow_prior = {}
        for key, row in all_fingerprints.get(source.id, {}).items():
            if (
                key in entity_index
                and row.get("followed") is True
                and row.get("selectors_hash") == config_hash
            ):
                follow_prior[key] = FollowPrior(
                    fingerprint=row["fingerprint"], followed=True
                )
```

When writing fingerprints:

```python
            config_hash = follow_selectors_hash(source.follow)
            for key, fingerprint in batch.followed_ok.items():
                current[key] = {
                    "fingerprint": fingerprint,
                    "followed": True,
                    "selectors_hash": config_hash,
                }
```

Skip rows already in `current` keep their existing dict (including hash) as today.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/test_runner.py -k follow tests/adapters/test_crawl.py tests/test_e2e_gz_zh.py -q`

Expected: PASS (`test_e2e_gz_zh` still only checks `followed is True`; extra hash key is fine).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/crawl.py \
  core/src/chreisplus/runner.py \
  core/tests/adapters/test_crawl.py \
  core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat: re-follow when crawl follow selectors change

Fingerprint rows store a hash of follow selectors so adding image extraction backfills once instead of skipping forever.
EOF
)"
```

---

### Task 4: `prepare_http_images` download, share, reject junk

**Files:**
- Create: `core/src/chreisplus/media/http_images.py`
- Modify: `core/src/chreisplus/media/__init__.py`
- Test: `core/tests/media/test_http_images.py`

**Interfaces:**
- Consumes: `HttpImagesMediaConfig`, `get_payload`, `PreparedMedia` / `MediaStats` / `commit_prepared_media` from `zip_images`, `upsert_key`
- Produces: `prepare_http_images(records, source, instance_dir, *, fixtures_dir, http, index, skipped_follow, followed_ok) -> PreparedMedia` that mutates `record["_media"]["bilder"]` in place

JPEG fixture bytes (same as ZIP tests): `JPEG = b"\xff\xd8\xff\xe0" + b"test-jpeg"`

- [ ] **Step 1: Write the failing tests**

Create `core/tests/media/test_http_images.py`:

```python
from __future__ import annotations

import hashlib
from pathlib import Path

import pytest

from chreisplus.register.models import (
    HttpImagesLimits,
    HttpImagesMediaConfig,
    Source,
)
from chreisplus.store.identity import upsert_key

JPEG = b"\xff\xd8\xff\xe0" + b"test-jpeg"
SVG = b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"


def _source() -> Source:
    return Source(
        id="prog",
        name="Prog",
        organisation={"name": "Org"},
        adapter="crawl",
        url="file:list.html",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={"titel": "title", "bilder": {"path": "_media.bilder"}},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="urheberrecht-vorbehalten",
        aktiv=True,
        media=HttpImagesMediaConfig(
            type="http_images",
            url_path="image",
            limit=1,
            bild_herkunft="quelle",
            limits=HttpImagesLimits(
                max_file_bytes=1024,
                max_entries=10,
                max_total_bytes=4096,
            ),
        ),
    )


def test_prepare_http_images_downloads_once_and_injects(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        calls.append(url)
        return JPEG

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", fake_get)
    source = _source()
    url = "https://example.org/a.jpg"
    records = [{"url": "https://example.org/a", "image": url, "title": "A"}]
    ext_id = upsert_key("prog", "https://example.org/a")
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "abc"},
    )
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    assert calls == [url]
    assert records[0]["_media"]["bilder"][0]["bild_herkunft"] == "quelle"
    assert records[0]["_media"]["bilder"][0]["bild_quelle_url"] == url
    assert records[0]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest}.jpg"
    assert (prepared.staging_dir / f"{digest}.jpg").read_bytes() == JPEG
    prepared.cleanup()


def test_prepare_http_images_shares_one_get_for_two_records(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []
    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: calls.append(url) or JPEG,
    )
    source = _source()
    url = "https://example.org/shared.jpg"
    records = [
        {"url": "https://example.org/a", "image": url},
        {"url": "https://example.org/b", "image": url},
    ]
    followed = {
        upsert_key("prog", "https://example.org/a"): "1",
        upsert_key("prog", "https://example.org/b"): "2",
    }
    prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    ).cleanup()
    assert calls == [url]
    assert (
        records[0]["_media"]["bilder"][0]["bild_url"]
        == records[1]["_media"]["bilder"][0]["bild_url"]
    )


def test_prepare_http_images_skips_svg_and_data_uri(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: SVG,
    )
    source = _source()
    records = [
        {"url": "https://example.org/a", "image": "data:image/gif;base64,xxxx"},
        {"url": "https://example.org/b", "image": "https://example.org/x.svg"},
    ]
    followed = {
        upsert_key("prog", rec["url"]): "1" for rec in records
    }
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    )
    assert "_media" not in records[0]
    assert "_media" not in records[1]
    assert prepared.stats.invalid >= 1
    prepared.cleanup()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/media/test_http_images.py -v`

Expected: FAIL (`prepare_http_images` not defined).

- [ ] **Step 3: Implement `http_images.py`**

Create `core/src/chreisplus/media/http_images.py`:

```python
from __future__ import annotations

import hashlib
import shutil
import tempfile
from pathlib import Path

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.media.zip_images import MediaStats, PreparedMedia, _remove_tree
from chreisplus.register.models import HttpImagesMediaConfig, Source
from chreisplus.store.identity import upsert_key
from chreisplus.transform.mapping import get_by_dotted_path

_JOINABLE = ("http://", "https://", "file:")


def _usable_image_url(raw: object) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    lowered = text.lower()
    if lowered.startswith("data:") or lowered.startswith("javascript:"):
        return None
    if lowered.startswith(_JOINABLE):
        return text
    return None


def _extension_for_body(body: bytes) -> str | None:
    if body.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(body) >= 12 and body.startswith(b"RIFF") and body[8:12] == b"WEBP":
        return ".webp"
    return None


def _digest_name(url: str, extension: str) -> str:
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    return f"{digest}{extension}"


def _digest_prefix(url: str) -> str:
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


def _existing_hashed_file(url: str, *folders: Path) -> Path | None:
    prefix = _digest_prefix(url)
    for folder in folders:
        if not folder.is_dir():
            continue
        for ext in (".jpg", ".png", ".webp"):
            path = folder / f"{prefix}{ext}"
            if path.is_file():
                return path
    return None


def _external_id(record: dict, source: Source) -> str | None:
    raw = get_by_dotted_path(record, source.external_id_path)
    if raw is None:
        return None
    text = str(raw).strip()
    return upsert_key(source.id, text) if text else None


def _bilder_item(source: Source, filename: str, quelle_url: str) -> dict[str, object]:
    media = source.media
    assert isinstance(media, HttpImagesMediaConfig)
    return {
        "bild_url": f"/bilder/{source.id}/{filename}",
        "bild_quelle_url": quelle_url,
        "bild_herkunft": media.bild_herkunft,
        "bild_urheber": None,
    }


def _copy_stored_bilder(
    stored: list,
    source: Source,
    target_dir: Path,
    staging_dir: Path,
) -> list[dict[str, object]]:
    prefix = f"/bilder/{source.id}/"
    copied: list[dict[str, object]] = []
    for image in stored:
        if not isinstance(image, dict):
            continue
        bild_url = image.get("bild_url")
        if not isinstance(bild_url, str) or not bild_url.startswith(prefix):
            continue
        name = bild_url[len(prefix) :]
        if not name or "/" in name:
            continue
        src = target_dir / name
        if not src.is_file():
            continue
        dest = staging_dir / name
        if not dest.exists():
            shutil.copyfile(src, dest)
        copied.append(image)
    return copied


def prepare_http_images(
    records: list[dict],
    source: Source,
    instance_dir: Path,
    *,
    fixtures_dir: Path,
    http: HttpConfig | None,
    index: dict[str, Path],
    skipped_follow: tuple[str, ...],
    followed_ok: dict[str, str],
) -> PreparedMedia:
    media = source.media
    if not isinstance(media, HttpImagesMediaConfig):
        raise ValueError("source must define http_images media")

    target_dir = Path(instance_dir) / "data" / "bilder" / source.id
    target_dir.parent.mkdir(parents=True, exist_ok=True)
    staging_dir = Path(
        tempfile.mkdtemp(prefix=f".{source.id}.staging-", dir=target_dir.parent)
    )
    staging_dir.chmod(0o755)

    skipped = set(skipped_follow)
    by_url: dict[str, dict[str, object]] = {}
    new_downloads = 0
    new_bytes = 0
    invalid = 0
    matched = 0
    selected = 0
    missing = 0
    bilder_by_key: dict[str, list[dict[str, object]]] = {}

    try:
        for record in records:
            external_id = _external_id(record, source)
            image_url = _usable_image_url(
                get_by_dotted_path(record, media.url_path)
            )
            stored: list | None = None
            if external_id is not None and external_id in index:
                import json

                document = json.loads(index[external_id].read_text(encoding="utf-8"))
                raw_bilder = document.get("bilder")
                if isinstance(raw_bilder, list) and raw_bilder:
                    stored = raw_bilder

            reuse_only = image_url is None and (
                external_id in skipped
                or (external_id is not None and external_id not in followed_ok)
            )
            if image_url is None:
                if reuse_only and stored:
                    copied = _copy_stored_bilder(
                        stored, source, target_dir, staging_dir
                    )
                    if copied:
                        record["_media"] = {"bilder": copied}
                        if external_id is not None:
                            bilder_by_key[external_id] = copied
                        selected += 1
                        matched += 1
                    else:
                        missing += 1
                else:
                    missing += 1
                continue

            matched += 1
            if new_downloads >= media.limits.max_entries or (
                new_bytes >= media.limits.max_total_bytes and image_url not in by_url
            ):
                if stored:
                    copied = _copy_stored_bilder(
                        stored, source, target_dir, staging_dir
                    )
                    if copied:
                        record["_media"] = {"bilder": copied}
                        selected += 1
                else:
                    missing += 1
                continue

            cached = by_url.get(image_url)
            existing = _existing_hashed_file(image_url, staging_dir, target_dir)
            if cached is not None:
                item = cached
            elif existing is not None:
                dest = staging_dir / existing.name
                if existing.parent != staging_dir:
                    shutil.copyfile(existing, dest)
                item = _bilder_item(source, dest.name, image_url)
                by_url[image_url] = item
            else:
                try:
                    body = get_payload(image_url, fixtures_dir, http)
                except (OSError, PermissionError, TimeoutError, ValueError):
                    if stored:
                        copied = _copy_stored_bilder(
                            stored, source, target_dir, staging_dir
                        )
                        if copied:
                            record["_media"] = {"bilder": copied}
                            selected += 1
                        else:
                            missing += 1
                    else:
                        missing += 1
                    continue
                if len(body) > media.limits.max_file_bytes:
                    invalid += 1
                    missing += 1
                    continue
                extension = _extension_for_body(body)
                if extension is None:
                    invalid += 1
                    missing += 1
                    continue
                if new_bytes + len(body) > media.limits.max_total_bytes:
                    if stored:
                        copied = _copy_stored_bilder(
                            stored, source, target_dir, staging_dir
                        )
                        if copied:
                            record["_media"] = {"bilder": copied}
                            selected += 1
                    else:
                        missing += 1
                    continue
                filename = _digest_name(image_url, extension)
                (staging_dir / filename).write_bytes(body)
                item = _bilder_item(source, filename, image_url)
                by_url[image_url] = item
                new_downloads += 1
                new_bytes += len(body)

            record["_media"] = {"bilder": [item]}
            if external_id is not None:
                bilder_by_key[external_id] = [item]
            selected += 1
    except Exception:
        _remove_tree(staging_dir)
        raise

    return PreparedMedia(
        bilder_by_key=bilder_by_key,
        staging_dir=staging_dir,
        target_dir=target_dir,
        stats=MediaStats(
            matched=matched,
            selected=selected,
            missing=missing,
            orphaned=0,
            invalid=invalid,
        ),
    )
```

Move `import json` to the module top in the real file (do not import inside the loop).

Export from `media/__init__.py`:

```python
from chreisplus.media.http_images import prepare_http_images
```

Add `"prepare_http_images"` to `__all__`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/media/test_http_images.py tests/media/test_zip_images.py -q`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/media/http_images.py \
  core/src/chreisplus/media/__init__.py \
  core/tests/media/test_http_images.py
git commit -m "$(cat <<'EOF'
feat: stage HTTP follow images without re-fetching a shared URL

Download one validated JPEG/PNG/WebP per record URL and reuse the same file when two records point at it.
EOF
)"
```

---

### Task 5: Runner dispatch, reuse, skip, fail, clear

**Files:**
- Modify: `core/src/chreisplus/runner.py` (`_start_media`, `_hold_zero_selection_media`, `_fetch_media_with_timeout` callers)
- Test: `core/tests/test_runner.py`
- Test: `core/tests/media/test_http_images.py` (reuse / skip / clear / follow_failed)

**Interfaces:**
- Consumes: `prepare_http_images(...)`, `batch.skipped_follow`, `batch.followed_ok`
- Produces: `_start_media(..., skipped_follow: tuple[str, ...], followed_ok: dict[str, str])` dispatches on `isinstance(source.media, HttpImagesMediaConfig)` and does **not** call `_fetch_media_with_timeout`. `_hold_zero_selection_media` returns immediately for `http_images`.

- [ ] **Step 1: Write the failing tests**

Append reuse/skip/clear cases to `core/tests/media/test_http_images.py`:

```python
def test_second_prepare_does_not_get_existing_url(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        calls.append(url)
        return JPEG

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", fake_get)
    source = _source()
    url = "https://example.org/a.jpg"
    records = [{"url": "https://example.org/a", "image": url}]
    ext_id = upsert_key("prog", "https://example.org/a")
    first = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    )
    first.commit()
    calls.clear()
    records2 = [{"url": "https://example.org/a", "image": url}]
    second = prepare_http_images(
        records2,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    )
    assert calls == []
    assert records2[0]["_media"]["bilder"][0]["bild_quelle_url"] == url
    second.cleanup()


def test_skipped_follow_reuses_stored_bilder(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda *args, **kwargs: (_ for _ in ()).throw(AssertionError("no GET")),
    )
    source = _source()
    url = "https://example.org/a.jpg"
    ext_id = upsert_key("prog", "https://example.org/a")
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest}.jpg").write_bytes(JPEG)
    entity = tmp_path / "entity.json"
    entity.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": f"/bilder/prog/{digest}.jpg",
                        "bild_quelle_url": url,
                        "bild_herkunft": "quelle",
                        "bild_urheber": None,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    records = [{"url": "https://example.org/a", "image": None}]
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: entity},
        skipped_follow=(ext_id,),
        followed_ok={},
    )
    assert records[0]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest}.jpg"
    prepared.cleanup()


def test_successful_follow_without_image_clears_bilder(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda *args, **kwargs: JPEG,
    )
    source = _source()
    url = "https://example.org/a.jpg"
    ext_id = upsert_key("prog", "https://example.org/a")
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest}.jpg").write_bytes(JPEG)
    entity = tmp_path / "entity.json"
    entity.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": f"/bilder/prog/{digest}.jpg",
                        "bild_quelle_url": url,
                        "bild_herkunft": "quelle",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    records = [{"url": "https://example.org/a", "image": None}]
    prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: entity},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    ).cleanup()
    assert "_media" not in records[0]
```

Add `import json` at the top of that test module.

Runner test: extend `_follow_instance` YAML in a **new** helper `_follow_images_yml()` copied from `FOLLOW_YML` plus:

```yaml
  image: "img.lozad::attr(data-src)"
mapping:
  ...
  bilder:
    path: _media.bilder
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
bildrechte: urheberrecht-vorbehalten
```

Detail HTML:

```html
<img class="lozad" data-src="file:hero.jpg">
<div class="partial"><p>gratis</p></div>
```

Write `hero.jpg` as `JPEG` bytes. Count `get_payload` via monkeypatch on `chreisplus.media.http_images.get_payload` wrapping the real function.

```python
def test_http_images_second_run_skips_follow_and_image_get(tmp_path: Path, monkeypatch):
    from chreisplus.adapters.files import get_payload as real_get

    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(JPEG)
    calls: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        calls.append(url)
        return real_get(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", wrapped)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert any(str(call).endswith("hero.jpg") or "hero.jpg" in str(call) for call in calls)
    yoga = _prog_yoga(instance)
    assert yoga["bilder"][0]["bild_herkunft"] == "quelle"
    image_calls = [c for c in calls if "hero.jpg" in str(c)]
    assert image_calls
    calls.clear()
    (fixtures / "detail.html").unlink()
    (fixtures / "hero.jpg").unlink()
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    later = _prog_yoga(instance)
    assert later["bilder"] == yoga["bilder"]
    assert later["beschreibung"] == yoga["beschreibung"]
    assert calls == []


def test_http_images_does_not_use_zip_archive_timeout(tmp_path: Path, monkeypatch):
    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(JPEG)
    monkeypatch.setattr("chreisplus.runner.MEDIA_TIMEOUT_S", 0.0001)
    # If dispatch wrongly wraps each image in the ZIP archive timeout executor
    # with 0.0001s, the source fails or media_failed. It must succeed.
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    assert "bilder" in _prog_yoga(instance)
```

Implement `_follow_images_instance` beside `_follow_instance`. Reuse `JPEG` already defined later in `test_runner.py` (line ~1256) **or** define a local `FOLLOW_JPEG` at the new tests to avoid moving the existing constant. Use `FOLLOW_JPEG = b"\xff\xd8\xff\xe0" + b"follow-jpeg"` next to the new tests.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/media/test_http_images.py tests/test_runner.py::test_http_images_second_run_skips_follow_and_image_get tests/test_runner.py::test_http_images_does_not_use_zip_archive_timeout -v`

Expected: FAIL (runner still calls ZIP prepare / `media.url` missing on HTTP config).

- [ ] **Step 3: Wire the runner**

Update `_start_media` signature and body:

```python
def _start_media(
    instance_dir: Path,
    source: Source,
    records: list[dict],
    *,
    fixtures_dir: Path,
    http: HttpConfig | None,
    index: dict[str, Path],
    skipped_follow: tuple[str, ...] = (),
    followed_ok: dict[str, str] | None = None,
) -> tuple[_MediaRun, list[dict]]:
    if source.media is None:
        return _MediaRun(configured=False), []
    followed = followed_ok or {}
    try:
        if isinstance(source.media, HttpImagesMediaConfig):
            prepared = prepare_http_images(
                records,
                source,
                instance_dir,
                fixtures_dir=fixtures_dir,
                http=http,
                index=index,
                skipped_follow=skipped_follow,
                followed_ok=followed,
            )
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
    except Exception as exc:
        preserved = _MediaRun(
            configured=True,
            status=MEDIA_PRESERVED,
            preserved_bilder=_existing_bilder(index),
        )
        return preserved, [alert("media_failed", "warn", message=str(exc))]
    return (
        _MediaRun(configured=True, status=MEDIA_UPDATED, prepared=prepared),
        [],
    )
```

Call site:

```python
    media, media_alerts = _start_media(
        instance_dir,
        source,
        batch.records,
        fixtures_dir=fixtures_dir,
        http=http,
        index=entity_index,
        skipped_follow=batch.skipped_follow,
        followed_ok=batch.followed_ok,
    )
```

Imports: `HttpImagesMediaConfig`, `prepare_http_images`.

`_hold_zero_selection_media`: add `source: Source` (or `media_type: str | None`). At the top:

```python
    if isinstance(source.media, HttpImagesMediaConfig):
        return
```

Pass `source` from `_import_batch`.

Type-narrow `_fetch_media_with_timeout` to ZIP `MediaConfig` (it reads `media.url`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/media/test_http_images.py tests/test_runner.py tests/test_e2e_gz_zh.py -q`

Expected: PASS (GZ e2e still has `bildrechte: keine` and no media; unchanged).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py \
  core/src/chreisplus/media/http_images.py \
  core/tests/media/test_http_images.py \
  core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat: run http_images after crawl follow without the ZIP archive clock

Reuse stored files on skip, clear them only after a successful follow with no image, and keep failed page fetches from wiping stock.
EOF
)"
```

---

### Task 6: GZ YAML, fixtures, e2e, loader contract

**Files:**
- Modify: `instance-zuerich/quellen/gz-zh.yml`
- Modify: `core/fixtures/gz-oerlikon/angebote/yoga.html`
- Modify: `core/fixtures/gz-affoltern/angebote/spieltreff.html`
- Create: `core/fixtures/gz-oerlikon/angebote/yoga.jpg` (JPEG magic + `yoga`)
- Create: `core/fixtures/gz-affoltern/angebote/spieltreff.jpg` (JPEG magic + `spiel`)
- Modify: `core/tests/test_e2e_gz_zh.py` (`AKTIVITAET_QUELLE` + assertions)
- Modify: `core/tests/test_zuerich_gz_quellen_load.py`

**Interfaces:**
- Consumes: Task 1–5
- Produces: live `gz-zh.yml` contract from the spec §5

- [ ] **Step 1: Write the failing contract + e2e assertions**

In `test_zuerich_gz_quellen_load.py`, after the existing follow asserts:

```python
    from chreisplus.register.models import HttpImagesMediaConfig

    assert aktivitaet.follow.selectors == {
        "detail": ".partial::html",
        "image": "img.lozad::attr(data-src)",
    }
    assert aktivitaet.mapping["bilder"] == {"path": "_media.bilder"}
    assert aktivitaet.bildrechte == "urheberrecht-vorbehalten"
    assert isinstance(aktivitaet.media, HttpImagesMediaConfig)
    assert aktivitaet.media.type == "http_images"
    assert aktivitaet.media.url_path == "image"
    assert aktivitaet.media.limit == 1
    assert aktivitaet.media.bild_herkunft == "quelle"
    assert aktivitaet.media.limits.max_file_bytes == 10485760
    assert aktivitaet.media.limits.max_entries == 4000
    assert aktivitaet.media.limits.max_total_bytes == 209715200
```

Remove or replace `assert aktivitaet.follow.selectors == {"detail": ".partial::html"}`.

In `test_e2e_gz_zh.py` `AKTIVITAET_QUELLE`, add the follow `image` selector, `bilder` mapping, `media` block (same numbers as spec), and `bildrechte: urheberrecht-vorbehalten`. After yoga/spiel beschreibung asserts:

```python
    assert yoga["bilder"][0]["bild_herkunft"] == "quelle"
    assert yoga["bilder"][0]["bild_url"].startswith("/bilder/gz-zh/")
    assert spiel["bilder"][0]["bild_herkunft"] == "quelle"
    yoga_file = yoga["bilder"][0]["bild_url"].rsplit("/", 1)[1]
    spiel_file = spiel["bilder"][0]["bild_url"].rsplit("/", 1)[1]
    assert (data / "bilder" / "gz-zh" / yoga_file).is_file()
    assert (data / "bilder" / "gz-zh" / spiel_file).is_file()
```

After fingerprints assert, also:

```python
    assert all(
        isinstance(row.get("selectors_hash"), str)
        for row in fingerprints["gz-zh"].values()
    )
```

Keep the existing second `--force` run that unlinks detail HTML. Also unlink the copied jpeg fixtures before the second run:

```python
    for path in fixtures.glob("gz-*/angebote/*.jpg"):
        path.unlink()
```

`tree_bytes(data)` must still match: images stay in `data/bilder/gz-zh/` via reuse.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest -q tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py -v`

Expected: FAIL (live YAML still `bildrechte: keine`, no media, fixtures lack lozad images).

- [ ] **Step 3: YAML + fixtures**

Update `instance-zuerich/quellen/gz-zh.yml`:

```yaml
follow:
  url: url
  selectors:
    detail: ".partial::html"
    image: "img.lozad::attr(data-src)"
  exclude:
    - .social-bookmark-icons
  required: false
mapping:
  titel: title
  weblokalisierung: url
  kategorien: sparten
  beschreibung:
    path: detail
    transform: html_text
  bilder:
    path: _media.bilder
```

(keep the rest of mapping/kategorien/pagination as today)

After `follow`, add:

```yaml
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
lizenz: urheberrecht-vorbehalten
bildrechte: urheberrecht-vorbehalten
```

(`lizenz` is already `urheberrecht-vorbehalten`; only `bildrechte` changes from `keine`.)

`yoga.html`:

```html
<img class="img-fluid w-100 lozad" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt="" data-src="file:gz-oerlikon/angebote/yoga.jpg">
<div class="partial">
  <div>Kosten</div>
  <p>gratis</p>
  <div>Anmeldung</div>
  <p>ohne Anmeldung</p>
  <p>Im Sprach-Café üben.</p>
  <div class="social-bookmark-icons"><a>Facebook</a></div>
</div>
```

`spieltreff.html`: same pattern with `file:gz-affoltern/angebote/spieltreff.jpg`.

Write the JPEG files (from `core/`):

```bash
python - <<'PY'
from pathlib import Path
Path("fixtures/gz-oerlikon/angebote/yoga.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"yoga")
Path("fixtures/gz-affoltern/angebote/spieltreff.jpg").write_bytes(b"\xff\xd8\xff\xe0" + b"spiel")
PY
```

Mirror the follow/media/bildrechte changes in `AKTIVITAET_QUELLE` in `test_e2e_gz_zh.py`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest -q tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py tests/test_runner.py tests/media/test_http_images.py tests/adapters/test_crawl.py tests/register/test_loader.py -q`

Expected: PASS

Then: `cd core && uv run pytest -q && uv run ruff check src tests`

Expected: PASS / ruff clean.

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/gz-zh.yml \
  core/fixtures/gz-oerlikon/angebote/yoga.html \
  core/fixtures/gz-oerlikon/angebote/yoga.jpg \
  core/fixtures/gz-affoltern/angebote/spieltreff.html \
  core/fixtures/gz-affoltern/angebote/spieltreff.jpg \
  core/tests/test_e2e_gz_zh.py \
  core/tests/test_zuerich_gz_quellen_load.py
git commit -m "$(cat <<'EOF'
feat: import GZ activity images from detail pages

Turn on http_images for gz-zh so each Aktivität keeps one quelle-tagged local file from the follow page.
EOF
)"
```

---

## Spec coverage (self-review)

| Spec section | Task |
|---|---|
| §1 one detail image, local `/bilder/`, `quelle`, `bildrechte` | 6 |
| §2 non-goals (standorte, web, live fetch, beispiel-stadt) | 6 (untouched files) |
| §4 data-src join, GETs after fetch_batch, not adapter_timeout / not MEDIA_TIMEOUT_S | 2, 5 |
| §5 YAML / oneOf schema / HttpImagesMediaConfig | 1, 6 |
| §6 `::attr(data-src)` urljoin, first lozad, no extra miss warning | 2 |
| §7 `selectors_hash` | 3 |
| §8 download, reuse, share, inject before transform, hash filename | 4, 5 |
| §8 skip reuse / follow_failed reuse / successful miss clears | 5 |
| §9 non-fatal GET errors; no ZIP zero-hold | 5 |
| §10 tests listed | 1–6 |
| §11 file list | all tasks |

No TBD/TODO. `prepare_http_images` signature is identical in Tasks 4 and 5. ZIP `MediaConfig` is unchanged; HTTP is `HttpImagesMediaConfig`.
