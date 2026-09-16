# Incremental crawl follow and per-source adapter timeout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let crawl `follow` finish a one-time GZ backfill, then skip unchanged detail GETs, by giving each Quelle its own adapter wall clock (`gz-zh` = 1800s).

**Architecture:** Optional `adapter_timeout_s` on the Quelle replaces the hard 30s `fetch_batch` cap. `_apply_follow` hashes listing fields, skips GET when `state/follow_fingerprints.json` says the record was already followed with the same hash, and the runner copies stored `beschreibung` onto skipped documents so upsert does not wipe them.

**Tech Stack:** Python 3.14, `quelle.json`, crawl adapter, runner, pytest, instance YAML (`instance-zuerich/quellen/gz-zh.yml`).

## Global Constraints

- `core/` never imports `instance-zuerich/` and does not hardcode `gz-zh` or `.partial`
- No live fetches of `gz-zh.ch` in tests; `file:` and HTTPServer only
- HTTP socket `timeout_s` stays 30; `rate_limit_seconds` stays 1; no parallel follow
- Default adapter wall clock stays 30 for sources that omit `adapter_timeout_s`
- Timeout / adapter exception: no upserts, no fingerprint write, no `source_runs`
- `--dry-run` does not write `follow_fingerprints.json`

## File map

| File | Responsibility |
|---|---|
| `core/schemas/quelle.json` | Optional `adapter_timeout_s` |
| `core/src/chreisplus/register/models.py` | `Source.adapter_timeout_s` |
| `core/src/chreisplus/register/loader.py` | Pass the field through |
| `core/src/chreisplus/runner.py` | Per-source timeout; prior map; carry-forward; persist fingerprints |
| `core/src/chreisplus/adapters/registry.py` | Pass `follow_prior` into crawl |
| `core/src/chreisplus/adapters/crawl.py` | Fingerprint; skip GET; `followed_ok` / skipped keys |
| `core/src/chreisplus/adapters/result.py` | `skipped_follow`, `followed_ok` on `AdapterBatch` |
| `instance-zuerich/quellen/gz-zh.yml` | `adapter_timeout_s: 1800`; `flags: ::attr(class)` |
| Tests listed per task | Schema, timeout, skip, carry-forward, GZ load/e2e |

---

### Task 1: Register `adapter_timeout_s`

**Files:**
- Modify: `core/schemas/quelle.json` (`properties`, after `public_url`)
- Modify: `core/src/chreisplus/register/models.py` (`Source`)
- Modify: `core/src/chreisplus/register/loader.py` (`load_quelle_file`)
- Test: `core/tests/register/test_loader.py`

**Interfaces:**
- Consumes: existing `quelle.json` `additionalProperties: false`
- Produces: `Source.adapter_timeout_s: float | None = None` (omitted YAML → `None`; runner default is Task 2)

- [ ] **Step 1: Write the failing tests**

In `core/tests/register/test_loader.py` add:

```python
def test_loads_adapter_timeout_s(tmp_path: Path):
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 1800
    path = tmp_path / "timed.yml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter_timeout_s == 1800


def test_omitted_adapter_timeout_s_is_none(tmp_path: Path):
    path = tmp_path / "gz-test.yml"
    path.write_text(MIN, encoding="utf-8")
    assert load_quelle_file(path).adapter_timeout_s is None


def test_adapter_timeout_s_rejects_zero_and_negative():
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 0
    assert validate_quelle(raw)
    raw["adapter_timeout_s"] = -1
    assert validate_quelle(raw)


def test_non_crawl_may_set_adapter_timeout_s(tmp_path: Path):
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 0.2
    path = tmp_path / "ics.yml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    assert load_quelle_file(path).adapter_timeout_s == 0.2
```

`MIN` is already an ICS source in this file.

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/register/test_loader.py::test_loads_adapter_timeout_s tests/register/test_loader.py::test_omitted_adapter_timeout_s_is_none tests/register/test_loader.py::test_adapter_timeout_s_rejects_zero_and_negative tests/register/test_loader.py::test_non_crawl_may_set_adapter_timeout_s -v`

Expected: FAIL (`adapter_timeout_s` additional property / `Source` unexpected keyword)

- [ ] **Step 3: Schema, model, loader**

In `core/schemas/quelle.json` `properties`, next to `public_url`, add:

```json
"adapter_timeout_s": {
  "type": "number",
  "exclusiveMinimum": 0,
  "description": "Runner wall clock in seconds for this source's fetch_batch. Omitted uses ADAPTER_TIMEOUT_S (30). Distinct from HTTP socket timeout_s."
}
```

On `Source` in `models.py`, after `records_path`:

```python
adapter_timeout_s: float | None = None
```

In `load_quelle_file`, pass `adapter_timeout_s=raw.get("adapter_timeout_s")`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/register/test_loader.py::test_loads_adapter_timeout_s tests/register/test_loader.py::test_omitted_adapter_timeout_s_is_none tests/register/test_loader.py::test_adapter_timeout_s_rejects_zero_and_negative tests/register/test_loader.py::test_non_crawl_may_set_adapter_timeout_s -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "feat(register): allow per-source adapter_timeout_s"
```

---

### Task 2: Per-source adapter wall clock in the runner

**Files:**
- Modify: `core/src/chreisplus/runner.py` (`_fetch_with_timeout`)
- Test: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `Source.adapter_timeout_s`
- Produces: `_adapter_timeout_s(source) -> float`; timeout error uses that number, not the global 30

- [ ] **Step 1: Write the failing tests**

Reuse `seed_instance`, `write_quelle`, `ORTE_YML`, `source_by_id`, `NOW`, `FIXTURES` already in `test_runner.py`. Add:

```python
def test_adapter_timeout_uses_source_seconds(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    before = tree_bytes(instance / "data")
    runs_before = (instance / "state" / "source_runs.json").read_bytes()

    def hang(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.4)
        return AdapterBatch(records=[])

    monkeypatch.setattr("chreisplus.runner.fetch_batch", hang)
    timed = ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.05\naktiv: true")
    write_quelle(instance, "orte.yml", timed)

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, now=NOW + timedelta(hours=1)
    )

    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert any("timed out after 0.05s" in e["message"] for e in src["errors"])
    assert tree_bytes(instance / "data") == before
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before
    assert code == 1


def test_adapter_timeout_override_allows_slow_fetch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance = seed_instance(tmp_path / "inst")

    def slow(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.05)
        from chreisplus.adapters.registry import fetch_batch as real

        return real(source, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.runner.fetch_batch", slow)
    monkeypatch.setattr("chreisplus.runner.ADAPTER_TIMEOUT_S", 0.01)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 2\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
```

Import `AdapterBatch` from `chreisplus.adapters.result` at the top of `test_runner.py`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/test_runner.py::test_adapter_timeout_uses_source_seconds tests/test_runner.py::test_adapter_timeout_override_allows_slow_fetch -v`

Expected: FAIL (message still `after 30s`, or the 0.01 global kills the slow fetch)

- [ ] **Step 3: Use the source timeout**

In `runner.py`:

```python
def _adapter_timeout_s(source: Source) -> float:
    if source.adapter_timeout_s is None:
        return ADAPTER_TIMEOUT_S
    return float(source.adapter_timeout_s)
```

Change `_fetch_with_timeout` to:

```python
def _fetch_with_timeout(
    source: Source, fixtures_dir: Path, http: HttpConfig | None
) -> AdapterBatch:
    timeout = _adapter_timeout_s(source)
    executor = ThreadPoolExecutor(max_workers=1)
    try:
        future = executor.submit(fetch_batch, source, fixtures_dir, http)
        return future.result(timeout=timeout)
    except FuturesTimeout as exc:
        raise TimeoutError(
            f"adapter {source.adapter!r} timed out after {timeout}s"
        ) from exc
    finally:
        executor.shutdown(wait=False, cancel_futures=True)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/test_runner.py::test_adapter_timeout_uses_source_seconds tests/test_runner.py::test_adapter_timeout_override_allows_slow_fetch tests/test_runner.py::test_adapter_error_leaves_files_and_skips_source_runs -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "feat(runner): honour per-source adapter_timeout_s"
```

---

### Task 3: Skip unchanged follow GETs in the crawl adapter

**Files:**
- Modify: `core/src/chreisplus/adapters/result.py`
- Modify: `core/src/chreisplus/adapters/crawl.py` (`fetch_batch`, `_apply_follow`, fingerprint helper)
- Modify: `core/src/chreisplus/adapters/registry.py`
- Modify: `core/src/chreisplus/register/models.py` (`CrawlFollow` docstring: required counts only needed GETs)
- Test: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Consumes: `CrawlFollow.selectors` keys (excluded from the hash)
- Produces:
  - `FollowPrior(fingerprint: str, followed: bool)` in `crawl.py`
  - `listing_fingerprint(record: dict, exclude: tuple[str, ...]) -> str`
  - `crawl.fetch_batch(..., follow_prior: Mapping[str, FollowPrior] | None = None)`
  - `registry.fetch_batch(..., follow_prior=None)` forwards to crawl only
  - `AdapterBatch.skipped_follow: tuple[str, ...]`
  - `AdapterBatch.followed_ok: dict[str, str]` mapping upsert_key → fingerprint after a successful GET

- [ ] **Step 1: Write the failing tests**

Keep existing follow tests (they call `fetch_batch` without `follow_prior` and must still GET). Add this import next to the other crawl imports:

```python
from chreisplus.adapters.crawl import FollowPrior, listing_fingerprint
from chreisplus.adapters.files import get_payload as real_get_payload
```

```python
def test_follow_skips_get_when_fingerprint_matches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item neu' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "flags": "::attr(class)",
        },
        follow=_follow(),
    )
    first = fetch_batch(src, tmp_path)
    key = "prog:file:detail.html"
    fingerprint = listing_fingerprint(first.records[0], ("detail",))
    seen: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        seen.append(url)
        return real_get_payload(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", wrapped)
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={key: FollowPrior(fingerprint=fingerprint, followed=True)},
    )
    assert "file:detail.html" not in seen
    assert key in batch.skipped_follow
    assert batch.records[0]["detail"] is None
    assert batch.issues == []


def test_follow_gets_when_class_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>cancelled</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "flags": "::attr(class)",
        },
        follow=_follow(),
    )
    seen: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        seen.append(url)
        return real_get_payload(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", wrapped)
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={
            "prog:file:detail.html": FollowPrior(fingerprint="stale", followed=True)
        },
    )
    assert "file:detail.html" in seen
    assert "prog:file:detail.html" in batch.followed_ok
    assert "cancelled" in batch.records[0]["detail"]


def test_follow_gets_when_not_followed(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    listing = fetch_batch(src, tmp_path)
    fingerprint = listing_fingerprint(listing.records[0], ("detail",))
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={
            "prog:file:detail.html": FollowPrior(
                fingerprint=fingerprint, followed=False
            )
        },
    )
    assert "gratis" in batch.records[0]["detail"]
    assert batch.skipped_follow == ()


def test_required_follow_all_skipped_stays_ok(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    first = fetch_batch(src, tmp_path)
    key = "prog:file:detail.html"
    fingerprint = listing_fingerprint(first.records[0], ("detail",))
    (tmp_path / "detail.html").unlink()
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={key: FollowPrior(fingerprint=fingerprint, followed=True)},
    )
    assert batch.skipped_follow == (key,)
    assert batch.issues == []
```

`test_follow_failed_fetch_warns_and_keeps_listing_fields` must still leave that key out of `followed_ok`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/adapters/test_crawl.py::test_follow_skips_get_when_fingerprint_matches tests/adapters/test_crawl.py::test_follow_gets_when_class_changes tests/adapters/test_crawl.py::test_follow_gets_when_not_followed tests/adapters/test_crawl.py::test_required_follow_all_skipped_stays_ok tests/adapters/test_crawl.py::test_required_follow_with_zero_successful_fetches_raises tests/adapters/test_crawl.py::test_follow_fills_inner_html_and_drops_excluded_nodes -v`

Expected: FAIL (`follow_prior` unexpected / `listing_fingerprint` missing)

- [ ] **Step 3: Implement skip + fingerprint**

`result.py`:

```python
@dataclass
class AdapterBatch:
    records: list[dict[str, Any]]
    issues: list[RecordIssue] = field(default_factory=list)
    skipped_follow: tuple[str, ...] = ()
    followed_ok: dict[str, str] = field(default_factory=dict)
```

In `crawl.py`:

```python
from collections.abc import Mapping
import hashlib

@dataclass(frozen=True)
class FollowPrior:
    fingerprint: str
    followed: bool


def listing_fingerprint(record: dict[str, Any], exclude: tuple[str, ...]) -> str:
    payload = {key: value for key, value in record.items() if key not in exclude}
    blob = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()
```

`fetch_batch`:

```python
def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: Mapping[str, FollowPrior] | None = None,
) -> AdapterBatch:
    records = _fetch_primary(source, fixtures_dir, http)
    issues: list[RecordIssue] = []
    skipped_follow: tuple[str, ...] = ()
    followed_ok: dict[str, str] = {}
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
        follow_issues, skipped_follow, followed_ok = _apply_follow(
            records,
            source.follow,
            fixtures_dir,
            http,
            source_id=source.id,
            external_id_path=source.external_id_path,
            follow_prior=follow_prior or {},
        )
        issues.extend(follow_issues)
    return AdapterBatch(
        records=records,
        issues=issues,
        skipped_follow=skipped_follow,
        followed_ok=followed_ok,
    )
```

`_apply_follow` — compute fingerprint **after** `setdefault` on selector keys, excluding those keys. Skip when `external_id` is in `follow_prior`, `prior.followed`, and `prior.fingerprint == fingerprint`. On skip, do not GET; append `external_id` to `skipped`. On GET success, `followed_ok[external_id] = fingerprint`. Replace `had_url` / `fetched` with `needed` / `fetched`: increment `needed` only when a GET is attempted; `if follow.required and needed > 0 and fetched == 0: raise ValueError("required follow fetched zero pages")`.

Return type: `tuple[list[RecordIssue], tuple[str, ...], dict[str, str]]`.

Registry:

```python
def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: Mapping[str, FollowPrior] | None = None,
) -> AdapterBatch:
    if source.adapter == "crawl":
        return crawl.fetch_batch(source, fixtures_dir, http, follow_prior=follow_prior)
    ...
```

Import `FollowPrior` in registry only if needed for the type hint; use `Mapping[str, object] | None` or `dict | None` to avoid a crawl import cycle. Prefer:

```python
follow_prior: dict | None = None,
```

and pass it through. Tests import `FollowPrior` from `crawl`.

Update `CrawlFollow` docstring: `required` fails when at least one record **needed a GET this run** and zero of those GETs succeeded. All-skipped is ok.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/adapters/test_crawl.py -v`

Expected: PASS (existing follow tests included)

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/adapters/result.py core/src/chreisplus/adapters/crawl.py core/src/chreisplus/adapters/registry.py core/src/chreisplus/register/models.py core/tests/adapters/test_crawl.py
git commit -m "feat(crawl): skip follow GETs when listing fingerprint matches"
```

---

### Task 4: Runner fingerprints and beschreibung carry-forward

**Files:**
- Modify: `core/src/chreisplus/runner.py`
- Test: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `AdapterBatch.skipped_follow`, `AdapterBatch.followed_ok`, `Source.follow`, entity index
- Produces:
  - `FOLLOW_FINGERPRINTS_PATH = Path("state") / "follow_fingerprints.json"`
  - `load_follow_fingerprints(instance_dir) -> dict[str, dict[str, dict]]`
  - invalid/unreadable file → `ValueError` → source `failed` before fetch (only when `source.follow is not None`)
  - prior keys omitted when the entity file is missing
  - persist on source `ok` (not dry-run): merge this source’s map; drop `delete_missing` ids; successful GET → `{fingerprint, followed: true}`; skip → keep row; `follow_failed` → do not set `followed`

- [ ] **Step 1: Write the failing tests**

Add a small crawl+follow YAML helper in `test_runner.py` (file: listing + detail). Use `seed_instance` kategorien (`meet` / `make` as in other crawl tests). Example:

```python
FOLLOW_YML = """\
id: prog
name: Prog
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:listing.html
frequenz: taeglich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: h2
  url: ::attr(data-link)
  flags: ::attr(class)
mapping:
  titel: title
  weblokalisierung: url
  beschreibung:
    path: detail
    transform: html_text
defaults:
  kategorien: [meet]
follow:
  url: url
  selectors:
    detail: ".partial::html"
  required: false
lizenz: cc0
bildrechte: keine
aktiv: true
"""
```

Tests:

1. First `run` writes `beschreibung.de` containing `gratis` and `state/follow_fingerprints.json` with `followed: true`.
2. Delete `detail.html`; second `run` status `ok`, same `beschreibung.de`, fingerprint file still present.
3. Change listing class `neu` → `abgesagt` with a new detail file; second run updates `beschreibung` (GET happened).
4. Corrupt `follow_fingerprints.json` with `{`; source `failed`, data unchanged, message about fingerprints.
5. Timeout test from Task 2: also assert fingerprint file absent or byte-identical if you created one before hang (hang before first success → file absent).

Wire fixtures: `seed_instance` + write `listing.html` / `detail.html` into `FIXTURES` copy. `seed_instance` uses shared `FIXTURES`; do not mutate repo fixtures. Copy fixtures into `tmp_path / "fixtures"` like `test_e2e_gz_zh.build_instance`.

```python
def _follow_instance(tmp_path: Path, *, article_class: str = "neu") -> tuple[Path, Path]:
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "listing.html").write_text(
        f"<article class='grid-item {article_class}' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "prog.yml", FOLLOW_YML)
    return instance, fixtures
```

`seed_instance` already writes `orte.yml`; replace or add `prog.yml` and delete `orte.yml` so only `prog` is due, or leave orte (needs `treffpunkte.json` in fixtures). Simplest: only write `prog.yml` on a fresh instance that still has kategorien:

Look at `seed_instance` — it copies beispiel kategorien and writes orte. For isolation, write prog and set orte `aktiv: false`, or don't call `seed_instance` and copy kategorien only (as e2e does).

Use the e2e pattern: mkdir quellen, copy `beispiel-stadt/kategorien.yml`, write only `prog.yml`.

```python
def test_follow_second_run_skips_detail_and_keeps_beschreibung(tmp_path: Path):
    ...
    code1, _ = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code1 == 0
    yoga = json.loads(next((instance / "data" / "aktivitaeten" / "prog").glob("*.json")).read_text())
    assert "gratis" in yoga["beschreibung"]["de"]
    state = json.loads((instance / "state" / "follow_fingerprints.json").read_text())
    assert state["prog"][yoga["external_id"]]["followed"] is True
    (fixtures / "detail.html").unlink()
    code2, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    assert code2 == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    later = json.loads(next((instance / "data" / "aktivitaeten" / "prog").glob("*.json")).read_text())
    assert later["beschreibung"] == yoga["beschreibung"]


def test_follow_class_change_refetches(tmp_path: Path):
    instance, fixtures = ...  # first run with neu / gratis
    run(...)
    (fixtures / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>abgesagt-text</p></div>",
        encoding="utf-8",
    )
    run(...)
    later = json.loads(...)
    assert "abgesagt-text" in later["beschreibung"]["de"]


def test_invalid_follow_fingerprints_fail_before_fetch(tmp_path: Path):
    instance, fixtures = ...
    run(...)  # success
    (instance / "state" / "follow_fingerprints.json").write_text("{", encoding="utf-8")
    before = tree_bytes(instance / "data")
    code, report = run(...)
    src = source_by_id(report, "prog")
    assert src["status"] == "failed"
    assert tree_bytes(instance / "data") == before
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/test_runner.py::test_follow_second_run_skips_detail_and_keeps_beschreibung tests/test_runner.py::test_follow_class_change_refetches tests/test_runner.py::test_invalid_follow_fingerprints_fail_before_fetch -v`

Expected: FAIL (no fingerprint file / second run `follow_failed` wipes or errors)

- [ ] **Step 3: Implement runner integration**

Constants next to `SOURCE_RUNS_PATH`:

```python
FOLLOW_FINGERPRINTS_PATH = Path("state") / "follow_fingerprints.json"
```

Load: if file missing, `{}`. If not a mapping of mappings with `fingerprint` str and `followed` bool, raise `ValueError("invalid follow fingerprints")`.

In `_run_source`, when `source.follow is not None`:

```python
try:
    all_fingerprints = load_follow_fingerprints(instance_dir)
except ValueError as exc:
    return source_report(..., status="failed", errors=[{"message": str(exc)}], alerts=[alert("source_failed", "alert")], ...)
source_fp = all_fingerprints.get(source.id, {})
index = load_index(...)  # already loaded later; load once before fetch
follow_prior = {}
for key, row in source_fp.items():
    if key in entity_index and row.get("followed") is True:
        follow_prior[key] = FollowPrior(fingerprint=row["fingerprint"], followed=True)
```

`entity_index` is currently loaded after fetch. Move `load_index` before fetch (needed for prior and still used after). Pass `follow_prior` into `_fetch_with_timeout` → `fetch_batch(..., follow_prior=follow_prior)`.

Carry-forward inside `_import_batch`, after a successful `transform_record`, if `external_id in batch.skipped_follow`:

```python
def _follow_mapped_fields(source: Source) -> tuple[str, ...]:
    if source.follow is None:
        return ()
    names: list[str] = []
    for name, expr in source.mapping.items():
        if isinstance(expr, dict) and expr.get("path") in source.follow.selectors:
            names.append(name)
    return tuple(names)


def _carry_follow_fields(document: dict, existing: dict, source: Source) -> None:
    for field in _follow_mapped_fields(source):
        if document.get(field) is None and existing.get(field) is not None:
            document[field] = existing[field]
```

Read `existing` from `entity_index[external_id]` when present.

After successful import (same `if not dry_run` block as `source_runs`):

```python
if source.follow is not None:
    merged = load_follow_fingerprints(instance_dir)  # already validated
    current = dict(merged.get(source.id, {}))
    for key in list(current):
        if key not in observed:
            del current[key]
    for key in batch.skipped_follow:
        if key in current:
            pass  # keep
    for key, fingerprint in batch.followed_ok.items():
        current[key] = {"fingerprint": fingerprint, "followed": True}
    merged[source.id] = current
    write_json(instance_dir / FOLLOW_FINGERPRINTS_PATH, merged)
```

Do **not** write this file on adapter timeout (fetch never returns). Invalid JSON path never fetches.

`_fetch_with_timeout` submit: `executor.submit(fetch_batch, source, fixtures_dir, http, follow_prior)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/test_runner.py::test_follow_second_run_skips_detail_and_keeps_beschreibung tests/test_runner.py::test_follow_class_change_refetches tests/test_runner.py::test_invalid_follow_fingerprints_fail_before_fetch tests/test_runner.py::test_adapter_timeout_uses_source_seconds tests/test_e2e_gz_zh.py -v`

Expected: PASS. Existing GZ e2e second run stays byte-identical; fingerprints appear as extra state files outside `data/`.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "feat(runner): persist follow fingerprints and carry beschreibung"
```

---

### Task 5: GZ Quelle — 1800s and listing class fingerprint

**Files:**
- Modify: `instance-zuerich/quellen/gz-zh.yml`
- Modify: `core/tests/test_zuerich_gz_quellen_load.py`
- Modify: `core/tests/test_e2e_gz_zh.py` (`AKTIVITAET_QUELLE` + second-run detail unlink)
- Modify: `core/fixtures/gz-zh-listing.json` (optional class on articles so `flags` is non-empty)

**Interfaces:**
- Consumes: Tasks 1–4
- Produces: live YAML `adapter_timeout_s: 1800`, `flags: ::attr(class)` unmapped; e2e second run survives deleted detail files

- [ ] **Step 1: Write the failing assertions**

In `test_zuerich_gz_quellen_load.py`:

```python
assert aktivitaet.adapter_timeout_s == 1800
assert aktivitaet.selectors["flags"] == "::attr(class)"
assert "flags" not in aktivitaet.mapping
```

In `test_e2e_gz_zh.py`, add `flags: ::attr(class)` to `AKTIVITAET_QUELLE` selectors (no mapping). After the first run assertions, before the second `run`:

```python
    detail_files = list(fixtures.glob("gz-*/angebote/*.html"))
    assert detail_files
    for path in detail_files:
        path.unlink()
```

Keep the existing `tree_bytes(data) == before` check. Add:

```python
    fingerprints = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert fingerprints["gz-zh"]
    assert all(row["followed"] is True for row in fingerprints["gz-zh"].values())
```

Put the fingerprint assert after the first run (before unlink).

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py -v`

Expected: FAIL (`adapter_timeout_s` is None / second run follow_failed)

- [ ] **Step 3: Update YAML and fixture**

`instance-zuerich/quellen/gz-zh.yml`:

- Top-level `adapter_timeout_s: 1800` (after `frequenz` or before `aktiv`)
- Under `selectors`: `flags: ::attr(class)`
- Do not map `flags`

`AKTIVITAET_QUELLE` in e2e: same `flags` selector (timeout omitted; fixtures are instant).

If `::attr(class)` on articles without a class returns `None`, fingerprint still works. Optional: add `class="grid-item"` already present in the fixture articles — the JSON cards are `class="grid-item"`. Confirm `gz-zh-listing.json` articles include `class="grid-item"` so `flags` is a string.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py tests/test_runner.py::test_follow_second_run_skips_detail_and_keeps_beschreibung tests/register/test_loader.py::test_loads_adapter_timeout_s tests/adapters/test_crawl.py -v`

Expected: PASS

Then: `uv run --project core pytest -v` and `uv run ruff check` / `uv run ruff format --check` in `core/`.

Expected: PASS, format clean.

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/gz-zh.yml core/tests/test_zuerich_gz_quellen_load.py core/tests/test_e2e_gz_zh.py core/fixtures/gz-zh-listing.json
git commit -m "feat(zuerich): give gz-zh a 30-minute adapter budget and class fingerprint"
```

---

## Spec coverage

| Spec section | Task |
|---|---|
| §5 `adapter_timeout_s` | 1, 2, 5 |
| §6 fingerprint / skip / `followed` / required | 3 |
| §7 carry-forward | 4 |
| §8 `follow_fingerprints.json` | 4 |
| §9 data flow | 4 |
| §10 timeout leaves disk | 2, 4 |
| §11 operator 1800s | 5 |
| §12 tests | 1–5 |
| Non-goal: no ETag, no UI badges, no standorte follow | — |

## Placeholder scan

No TBD. `FollowPrior` lives in `crawl.py`. Registry uses untyped `follow_prior` to avoid importing crawl types. `_adapter_timeout_s` is defined in Task 2 and reused in Task 4.
