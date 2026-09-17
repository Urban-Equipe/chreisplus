# Source Health Monitoring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Classify every source run as `ok` / `warn` / `fail`, suppress deletes on a ≥50% item-count drop, log each run to admin-only PocketBase `quellen_laeufe`, and email `info@chreisplus.ch` only on failure transitions (plus a recovery mail).

**Architecture:** Pure `classify_source_health` in the runner before deletes. Best-effort Python stdlib PocketBase HTTP + Infomaniak SMTP after canonical writes. `--dry-run` and missing `PB_API_TOKEN` skip the log. Git/JSON and `state/run-report.json` stay the fallback. No new services or Python dependencies.

**Tech Stack:** Python 3.12, pytest, stdlib `urllib` + `smtplib`, PocketBase 0.40.2 JS migrations/hooks, Astro diagnosis page, Vitest.

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-17-source-health-monitoring-design.md`.
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- No new Python dependencies. Do not send PocketBase HTTP through `adapters/http.py` (robots.txt).
- PocketBase holds the run log only — never entity content.
- PocketBase bool `required` means “must be true”: do not set it on `mail_sent`.
- PocketBase number `required` means “must be non-zero”: do not set it on `item_count` or `previous_item_count`.
- Mail is plain text only. No HTML, no tracking pixels, no third-party mail SaaS.
- Exit code stays 1 only when every *due* source has `status=failed`. PB/SMTP must never change it.
- `--dry-run` writes nothing under `data/` or `state/`, no PB row, no mail.
- Do not implement stale-data options A–E. Do not auto-edit `quellen/*.yml`.
- Do not modify or commit unrelated dirty files (`.impeccable/`, `DESIGN.md`, organisation-eintragen work).

---

## File Map

- `core/src/chreisplus/health.py` — thresholds + `classify_source_health` + `HealthDecision`
- `core/tests/test_health.py` — classification matrix
- `core/src/chreisplus/report.py` — `health`, `item_count`, `previous_item_count` on `source_report`
- `core/src/chreisplus/runner.py` — previous file count at start; classify before deletes; `source_runs` only on ok/warn; call logger
- `core/tests/test_runner.py` — zero_records / drop / dry-run / logger isolation
- `core/src/chreisplus/health_log.py` — env, debounce, PB client, SMTP, `log_source_run`
- `core/tests/test_health_log.py` — debounce, skip, PB-down, SMTP-down
- `core/pocketbase/pb_migrations/1789747200_quellen_laeufe.js` — collection
- `core/pocketbase/pb_hooks/quellen_laeufe.pb.js` — 90-day prune
- `core/web/test/quellen-laeufe-migration.test.ts` — source-level migration contract
- `core/web/src/lib/inventory.ts` + `types.ts` — `sourceHealthRows`
- `core/web/src/pages/de/index.astro` — per-source health table
- `docs/ARCHITEKTUR.md`, `README.md`, `core/pocketbase/README.md` — operator notes

---

### Task 1: Classify source health

**Files:**
- Create: `core/src/chreisplus/health.py`
- Test: `core/tests/test_health.py`

**Interfaces:**
- Consumes: `alert(kind: str, severity: str, **details: object) -> dict` from `chreisplus.report`
- Produces:
  - `DROP_FAIL_RATIO = 0.5`
  - `DROP_WARN_RATIO = 0.7`
  - `MIN_PREVIOUS_FOR_DROP = 6`
  - `ERROR_FAIL_RATE = 0.5`
  - `ERROR_WARN_RATE = 0.2`
  - `MIN_OBSERVED_FOR_ERROR_RATE = 5`
  - `@dataclass(frozen=True) class HealthDecision: health: str; suppress_deletes: bool; extra_alerts: tuple[dict, ...]; item_count: int; previous_item_count: int | None; error_message: str | None`
  - `def classify_source_health(*, status: str, alerts: list[dict], errors: list[dict], observed_count: int, previous_item_count: int | None) -> HealthDecision`

- [ ] **Step 1: Write the failing tests**

Create `core/tests/test_health.py`:

```python
from chreisplus.health import classify_source_health
from chreisplus.report import alert


def _decision(**kwargs):
    defaults = {
        "status": "ok",
        "alerts": [],
        "errors": [],
        "observed_count": 10,
        "previous_item_count": 10,
    }
    defaults.update(kwargs)
    return classify_source_health(**defaults)


def test_skipped_is_ok():
    d = _decision(status="skipped", observed_count=0, previous_item_count=None)
    assert d.health == "ok"
    assert d.suppress_deletes is False
    assert d.item_count == 0
    assert d.extra_alerts == ()


def test_source_failed_is_fail():
    d = _decision(
        status="failed",
        alerts=[alert("source_failed", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert d.health == "fail"
    assert d.suppress_deletes is False
    assert d.item_count == 0


def test_zero_records_after_files_is_fail():
    d = _decision(
        alerts=[alert("zero_records", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert d.health == "fail"
    assert d.extra_alerts == ()


def test_zero_records_first_run_is_warn():
    d = _decision(
        alerts=[alert("zero_records", "warn")],
        observed_count=0,
        previous_item_count=0,
    )
    assert d.health == "warn"


def test_drop_half_or_more_is_fail_and_suppresses_deletes():
    d = _decision(observed_count=3, previous_item_count=8)
    assert d.health == "fail"
    assert d.suppress_deletes is True
    assert d.item_count == 3
    assert d.previous_item_count == 8
    kinds = [a["kind"] for a in d.extra_alerts]
    assert kinds == ["item_count_drop"]
    assert d.extra_alerts[0]["severity"] == "alert"
    assert d.extra_alerts[0]["previous"] == 8
    assert d.extra_alerts[0]["current"] == 3


def test_drop_thirty_percent_is_warn_and_allows_deletes():
    d = _decision(observed_count=6, previous_item_count=10)
    assert d.health == "warn"
    assert d.suppress_deletes is False
    assert d.extra_alerts[0]["kind"] == "item_count_drop"
    assert d.extra_alerts[0]["severity"] == "warn"


def test_tiny_previous_count_skips_drop_detection():
    d = _decision(observed_count=1, previous_item_count=5)
    assert d.health == "ok"
    assert d.extra_alerts == ()


def test_zero_observed_does_not_add_drop_alert():
    d = _decision(
        alerts=[alert("zero_records", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert not any(a["kind"] == "item_count_drop" for a in d.extra_alerts)


def test_required_fields_half_is_fail():
    errors = [{"external_id": f"s:n{i}", "message": "titel"} for i in range(5)]
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "fail"
    assert d.suppress_deletes is False
    assert d.extra_alerts[0]["kind"] == "required_fields_missing"
    assert d.extra_alerts[0]["severity"] == "alert"
    assert d.extra_alerts[0]["rate"] == 0.5


def test_required_fields_twenty_percent_is_warn():
    errors = [{"external_id": f"s:n{i}", "message": "titel"} for i in range(2)]
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "warn"
    assert d.extra_alerts[0]["kind"] == "required_fields_missing"
    assert d.extra_alerts[0]["severity"] == "warn"


def test_missing_id_errors_do_not_count_toward_rate():
    errors = [{"external_id": None, "message": "missing external id"}] * 10
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "ok"
    assert d.extra_alerts == ()


def test_media_preserved_alert_severity_is_still_warn_health():
    d = _decision(alerts=[alert("media_preserved", "alert")])
    assert d.health == "warn"
    assert d.suppress_deletes is False


def test_geo_warn_is_warn():
    d = _decision(alerts=[alert("geo_missing", "warn", message="no coords")])
    assert d.health == "warn"


def test_healthy_run_is_ok():
    d = _decision()
    assert d.health == "ok"
    assert d.suppress_deletes is False
    assert d.extra_alerts == ()
    assert d.error_message is None


def test_fail_beats_warn():
    d = _decision(
        alerts=[alert("geo_missing", "warn")],
        observed_count=3,
        previous_item_count=8,
    )
    assert d.health == "fail"


def test_error_message_prefers_extra_alert_then_errors():
    d = _decision(observed_count=3, previous_item_count=8)
    assert "item_count_drop" in (d.error_message or "")
    d2 = _decision(
        errors=[{"external_id": "s:1", "message": "boom"}],
        observed_count=10,
        previous_item_count=10,
    )
    assert d2.error_message == "boom"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_health.py -v`

Expected: FAIL with `ModuleNotFoundError: No module named 'chreisplus.health'` (or `classify_source_health` import error).

- [ ] **Step 3: Write minimal implementation**

Create `core/src/chreisplus/health.py`:

```python
from __future__ import annotations

from dataclasses import dataclass

from chreisplus.report import alert

DROP_FAIL_RATIO = 0.5
DROP_WARN_RATIO = 0.7
MIN_PREVIOUS_FOR_DROP = 6
ERROR_FAIL_RATE = 0.5
ERROR_WARN_RATE = 0.2
MIN_OBSERVED_FOR_ERROR_RATE = 5

_RANK = {"ok": 0, "warn": 1, "fail": 2}


@dataclass(frozen=True)
class HealthDecision:
    health: str
    suppress_deletes: bool
    extra_alerts: tuple[dict, ...]
    item_count: int
    previous_item_count: int | None
    error_message: str | None


def classify_source_health(
    *,
    status: str,
    alerts: list[dict],
    errors: list[dict],
    observed_count: int,
    previous_item_count: int | None,
) -> HealthDecision:
    extra: list[dict] = []
    health = "ok"
    suppress_deletes = False

    def bump(next_health: str) -> None:
        nonlocal health
        if _RANK[next_health] > _RANK[health]:
            health = next_health

    if status == "skipped":
        return HealthDecision(
            health="ok",
            suppress_deletes=False,
            extra_alerts=(),
            item_count=observed_count,
            previous_item_count=previous_item_count,
            error_message=None,
        )

    kinds = {item.get("kind") for item in alerts}
    if status == "failed" or "source_failed" in kinds:
        bump("fail")
    if any(item.get("kind") == "zero_records" for item in alerts):
        zero = next(item for item in alerts if item.get("kind") == "zero_records")
        bump("fail" if zero.get("severity") == "alert" else "warn")

    if (
        status != "failed"
        and observed_count > 0
        and previous_item_count is not None
        and previous_item_count >= MIN_PREVIOUS_FOR_DROP
    ):
        ratio = observed_count / previous_item_count
        if ratio <= DROP_FAIL_RATIO:
            extra.append(
                alert(
                    "item_count_drop",
                    "alert",
                    previous=previous_item_count,
                    current=observed_count,
                    message=(
                        "item_count_drop: "
                        f"{observed_count} of {previous_item_count} previous items"
                    ),
                )
            )
            bump("fail")
            suppress_deletes = True
        elif ratio <= DROP_WARN_RATIO:
            extra.append(
                alert(
                    "item_count_drop",
                    "warn",
                    previous=previous_item_count,
                    current=observed_count,
                    message=(
                        "item_count_drop: "
                        f"{observed_count} of {previous_item_count} previous items"
                    ),
                )
            )
            bump("warn")

    observed_errors = sum(1 for item in errors if item.get("external_id"))
    if (
        status != "failed"
        and observed_count >= MIN_OBSERVED_FOR_ERROR_RATE
    ):
        rate = observed_errors / observed_count
        if rate >= ERROR_FAIL_RATE:
            extra.append(
                alert(
                    "required_fields_missing",
                    "alert",
                    rate=rate,
                    message=f"required_fields_missing: {rate:.0%} of observed records",
                )
            )
            bump("fail")
        elif rate >= ERROR_WARN_RATE:
            extra.append(
                alert(
                    "required_fields_missing",
                    "warn",
                    rate=rate,
                    message=f"required_fields_missing: {rate:.0%} of observed records",
                )
            )
            bump("warn")

    if health != "fail":
        for item in alerts:
            if item.get("kind") == "media_preserved":
                bump("warn")
            elif item.get("severity") == "warn":
                bump("warn")

    message = None
    if extra:
        message = str(extra[0].get("message") or extra[0]["kind"])
    elif errors:
        message = str(errors[0].get("message") or "")
    elif alerts:
        first = alerts[0]
        message = str(first.get("message") or first.get("kind") or "")
    if message == "":
        message = None

    return HealthDecision(
        health=health,
        suppress_deletes=suppress_deletes,
        extra_alerts=tuple(extra),
        item_count=observed_count,
        previous_item_count=previous_item_count,
        error_message=message,
    )
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_health.py -v`

Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/health.py core/tests/test_health.py
git commit -m "$(cat <<'EOF'
feat(core): classify per-source harvest health

EOF
)"
```

---

### Task 2: Wire health into the runner and close the drop-delete hole

**Files:**
- Modify: `core/src/chreisplus/report.py`
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `classify_source_health` / `HealthDecision` from Task 1
- Produces:
  - `source_report(..., health: str = "ok", item_count: int = 0, previous_item_count: int | None = None)` includes those keys on every source entry
  - `_entity_file_count(instance_dir: Path, source: Source) -> int` counted at the **start** of `_run_source`
  - Deletes run only when `observed` is non-empty, entity is not `organisation`, and `decision.suppress_deletes` is false
  - `source_runs.json` updated only when `not dry_run` and `decision.health in {"ok", "warn"}`

- [ ] **Step 1: Write the failing tests**

In `core/tests/test_runner.py`, add a helper near the other YAML fixtures and these tests. Also extend `test_empty_payload_after_prior_data_zero_records_alert_no_delete` and `test_zero_records_first_run_is_warn` as shown.

Append:

```python
def write_places(path: Path, count: int, *, title: str | None = "Place") -> None:
    rows = []
    for i in range(count):
        row = {
            "id": f"p{i}",
            "address": "Teststrasse 1, 8000 Zürich",
            "lat": 47.38,
            "lon": 8.54,
        }
        if title is not None:
            row["title"] = f"{title} {i}"
        rows.append(row)
    path.write_text(json.dumps(rows) + "\n", encoding="utf-8")
```

Add assertions inside `test_empty_payload_after_prior_data_zero_records_alert_no_delete` after `src = source_by_id(...)`:

```python
    runs_after_first = json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    )
    # ... existing second run ...
    assert src["health"] == "fail"
    assert src["item_count"] == 0
    assert json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    ) == runs_after_first
```

(`runs_after_first` must be captured **before** the empty second run. Read it immediately after the first `run(...)`.)

In `test_zero_records_first_run_is_warn` add:

```python
    assert src["health"] == "warn"
```

In `test_manuell_source_failed_with_alert` add:

```python
    assert src["health"] == "fail"
```

New tests:

```python
def test_item_count_drop_fail_keeps_files_and_skips_source_runs(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 8)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    runs_before = (instance / "state" / "source_runs.json").read_bytes()
    before = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert len(before) == 8

    write_places(payload, 3)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "fail"
    assert src["item_count"] == 3
    assert src["previous_item_count"] == 8
    assert src["removed"] == 0
    assert any(
        a["kind"] == "item_count_drop" and a["severity"] == "alert"
        for a in src["alerts"]
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert len(after) == 8
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before


def test_item_count_drop_warn_still_deletes(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 10)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    write_places(payload, 6)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "warn"
    assert src["removed"] == 4
    assert any(
        a["kind"] == "item_count_drop" and a["severity"] == "warn"
        for a in src["alerts"]
    )
    assert "orte" in json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    )


def test_required_fields_collapse_is_fail(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 10)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    write_places(payload, 5)
    missing = json.loads(payload.read_text(encoding="utf-8"))
    for row in json.loads(
        json.dumps(
            [
                {
                    "id": f"p{i}",
                    "address": "Teststrasse 1, 8000 Zürich",
                    "lat": 47.38,
                    "lon": 8.54,
                }
                for i in range(5, 10)
            ]
        )
    ):
        missing.append(row)
    payload.write_text(json.dumps(missing) + "\n", encoding="utf-8")

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "fail"
    assert src["item_count"] == 10
    assert any(a["kind"] == "required_fields_missing" for a in src["alerts"])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_runner.py::test_item_count_drop_fail_keeps_files_and_skips_source_runs core/tests/test_runner.py::test_empty_payload_after_prior_data_zero_records_alert_no_delete -v`

Expected: FAIL on `src["health"]` (`KeyError` or assertion).

- [ ] **Step 3: Write minimal implementation**

In `core/src/chreisplus/report.py`, add the three keys to `source_report`:

```python
def source_report(
    *,
    id: str,
    status: str,
    skip_reason: str | None = None,
    new: int = 0,
    changed: int = 0,
    removed: int = 0,
    errors: list | None = None,
    alerts: list | None = None,
    geo: dict[str, int] | None = None,
    media: dict[str, object] | None = None,
    health: str = "ok",
    item_count: int = 0,
    previous_item_count: int | None = None,
) -> dict:
    report = {
        "id": id,
        "status": status,
        "skip_reason": skip_reason,
        "new": new,
        "changed": changed,
        "removed": removed,
        "errors": list(errors or []),
        "alerts": list(alerts or []),
        "health": health,
        "item_count": item_count,
        "previous_item_count": previous_item_count,
    }
    if geo is not None:
        report["geo"] = geo
    if media is not None:
        report["media"] = media
    return report
```

In `core/src/chreisplus/runner.py`:

1. Import `classify_source_health` from `chreisplus.health`.
2. Replace `_had_entity_files` with a count used at the start of `_run_source`:

```python
def _entity_file_count(instance_dir: Path, source: Source) -> int:
    folder = source_dir(instance_dir, source.entitaet, source.id)
    if not folder.is_dir():
        return 0
    if source.entitaet == "organisation":
        return int((folder / f"{source.id}.json").is_file())
    return sum(1 for _ in folder.glob("*.json"))
```

Keep `_had_entity_files` as `return _entity_file_count(instance_dir, source) > 0` or inline `previous_count = _entity_file_count(...)` / `had_files = previous_count > 0` at the start of `_run_source` (before fetch). Pass `previous_count` into `_import_batch`.

3. Every `source_report(...)` in `_run_source` for skip/fail must set `health` (`ok` when skipped, `fail` when fetch/org/geo failed), `item_count=0`, `previous_item_count=previous_count`. YAML load failure in `run()` uses `health="fail"`.

4. At the end of `_import_batch`, after org sidecar upsert, **before** deletes:

```python
    if not observed:
        severity = "alert" if had_files else "warn"
        alerts.append(alert("zero_records", severity))

    decision = classify_source_health(
        status="ok",
        alerts=alerts,
        errors=errors,
        observed_count=len(observed),
        previous_item_count=previous_count,
    )
    alerts.extend(decision.extra_alerts)

    if (
        observed
        and source.entitaet != "organisation"
        and not decision.suppress_deletes
    ):
        removed = _delete_missing(
            instance_dir,
            source.entitaet,
            source.id,
            observed,
            dry_run=dry_run,
            index=entity_index,
        )

    if not dry_run:
        last_seen = load_last_seen(instance_dir)
        for key in last_seen_keys:
            last_seen[key] = now_iso
        write_last_seen(instance_dir, last_seen)
        if decision.health in {"ok", "warn"}:
            runs = load_source_runs(instance_dir)
            runs[source.id] = now_iso
            write_source_runs(instance_dir, runs)

    return source_report(
        id=source.id,
        status="ok",
        new=new,
        changed=changed,
        removed=removed,
        errors=errors,
        alerts=alerts,
        geo=geo,
        media=media.report(),
        health=decision.health,
        item_count=decision.item_count,
        previous_item_count=decision.previous_item_count,
    )
```

Remove the old `if not observed: ... elif ...: _delete_missing` / unconditional `write_source_runs` block this replaces.

Geo-required early return in `_import_batch` must pass `health="fail"`, `item_count=len(observed)` (or 0 if you prefer; spec says fetch-failed uses 0 — this path did fetch, use `len(observed)`), and `previous_item_count=previous_count`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_runner.py core/tests/test_e2e_beispiel_stadt.py core/tests/test_cli.py -q`

Expected: PASS. If an e2e assertion compares the full source dict and now sees `health`, update that assertion to include `health`, `item_count`, and `previous_item_count` rather than weakening it.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/report.py core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat(core): suppress deletes on harvest collapse and record health

EOF
)"
```

---

### Task 3: Mail copy and debounce decision

**Files:**
- Create: `core/src/chreisplus/health_log.py` (start of this module)
- Test: `core/tests/test_health_log.py`

**Interfaces:**
- Consumes: none from Task 2 except field names `health`, `source_id`
- Produces:
  - `@dataclass(frozen=True) class PreviousLauf: health: str; mail_sent: bool`
  - `def decide_mail(health: str, previous: PreviousLauf | None) -> str | None` → `"failure"` | `"recovery"` | `None`
  - `def failure_mail(*, source_id: str, source_name: str, status: str, health: str, error_message: str | None, item_count: int, previous_item_count: int | None, source_url: str | None, last_ok_at: str | None, diagnosis_url: str | None, quellen_url: str | None) -> tuple[str, str]`
  - `def recovery_mail(*, source_id: str, item_count: int, gelaufen_am: str) -> tuple[str, str]`
  - `DEFAULT_ALERT_EMAIL = "info@chreisplus.ch"`

- [ ] **Step 1: Write the failing tests**

Create `core/tests/test_health_log.py`:

```python
from chreisplus.health_log import (
    PreviousLauf,
    decide_mail,
    failure_mail,
    recovery_mail,
)


def test_decide_mail_first_fail_sends_failure():
    assert decide_mail("fail", None) == "failure"


def test_decide_mail_fail_after_ok_sends_failure():
    assert decide_mail("fail", PreviousLauf(health="ok", mail_sent=False)) == "failure"
    assert decide_mail("fail", PreviousLauf(health="warn", mail_sent=False)) == "failure"


def test_decide_mail_repeat_fail_is_silent_when_already_sent():
    assert decide_mail("fail", PreviousLauf(health="fail", mail_sent=True)) is None


def test_decide_mail_retries_when_previous_fail_mail_not_sent():
    assert decide_mail("fail", PreviousLauf(health="fail", mail_sent=False)) == "failure"


def test_decide_mail_recovery_only_from_fail_to_ok():
    assert decide_mail("ok", PreviousLauf(health="fail", mail_sent=True)) == "recovery"
    assert decide_mail("warn", PreviousLauf(health="fail", mail_sent=True)) is None
    assert decide_mail("ok", PreviousLauf(health="warn", mail_sent=False)) is None


def test_decide_mail_warn_never_mails():
    assert decide_mail("warn", None) is None
    assert decide_mail("ok", None) is None


def test_failure_mail_is_plain_text_with_required_lines():
    subject, body = failure_mail(
        source_id="orte",
        source_name="Test Orte",
        status="ok",
        health="fail",
        error_message="item_count_drop: 3 of 8 previous items",
        item_count=3,
        previous_item_count=8,
        source_url="https://example.org/programm",
        last_ok_at="2026-08-28T12:00:00+02:00",
        diagnosis_url="https://atlas.example/de/",
        quellen_url="https://atlas.example/de/quellen/",
    )
    assert subject == "chreisplus: Quelle orte fehlgeschlagen"
    assert "<" not in body
    assert "Test Orte" in body
    assert "source_id: orte" in body
    assert "health: fail" in body
    assert "item_count: 3" in body
    assert "previous_item_count: 8" in body
    assert "https://example.org/programm" in body
    assert "2026-08-28T12:00:00+02:00" in body
    assert "https://atlas.example/de/" in body
    assert "https://atlas.example/de/quellen/" in body


def test_failure_mail_omits_site_links_when_unset():
    subject, body = failure_mail(
        source_id="orte",
        source_name="Test Orte",
        status="failed",
        health="fail",
        error_message=None,
        item_count=0,
        previous_item_count=None,
        source_url=None,
        last_ok_at=None,
        diagnosis_url=None,
        quellen_url=None,
    )
    assert subject == "chreisplus: Quelle orte fehlgeschlagen"
    assert "/de/" not in body


def test_recovery_mail_body():
    subject, body = recovery_mail(
        source_id="orte",
        item_count=8,
        gelaufen_am="2026-09-17T12:00:00+02:00",
    )
    assert subject == "chreisplus: Quelle orte wieder in Ordnung"
    assert "item_count: 8" in body
    assert "2026-09-17T12:00:00+02:00" in body
    assert "<" not in body
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_health_log.py -v`

Expected: FAIL with `ModuleNotFoundError: No module named 'chreisplus.health_log'`.

- [ ] **Step 3: Write minimal implementation**

Create `core/src/chreisplus/health_log.py` with only the Task 3 symbols (more functions land in Task 4):

```python
from __future__ import annotations

from dataclasses import dataclass

DEFAULT_ALERT_EMAIL = "info@chreisplus.ch"


@dataclass(frozen=True)
class PreviousLauf:
    health: str
    mail_sent: bool


def decide_mail(health: str, previous: PreviousLauf | None) -> str | None:
    prev_health = previous.health if previous is not None else None
    prev_sent = previous.mail_sent if previous is not None else False
    if health == "fail":
        if prev_health != "fail":
            return "failure"
        if not prev_sent:
            return "failure"
        return None
    if health == "ok" and prev_health == "fail":
        return "recovery"
    return None


def failure_mail(
    *,
    source_id: str,
    source_name: str,
    status: str,
    health: str,
    error_message: str | None,
    item_count: int,
    previous_item_count: int | None,
    source_url: str | None,
    last_ok_at: str | None,
    diagnosis_url: str | None,
    quellen_url: str | None,
) -> tuple[str, str]:
    lines = [
        f"name: {source_name}",
        f"source_id: {source_id}",
        f"status: {status}",
        f"health: {health}",
        f"error_message: {error_message or '-'}",
        f"item_count: {item_count}",
        f"previous_item_count: {previous_item_count if previous_item_count is not None else '-'}",
        f"source_url: {source_url or '-'}",
        f"last_ok_at: {last_ok_at or '-'}",
    ]
    if diagnosis_url:
        lines.append(f"diagnosis: {diagnosis_url}")
    if quellen_url:
        lines.append(f"quellenverzeichnis: {quellen_url}")
    return f"chreisplus: Quelle {source_id} fehlgeschlagen", "\n".join(lines) + "\n"


def recovery_mail(
    *,
    source_id: str,
    item_count: int,
    gelaufen_am: str,
) -> tuple[str, str]:
    body = (
        f"source_id: {source_id}\n"
        f"item_count: {item_count}\n"
        f"gelaufen_am: {gelaufen_am}\n"
    )
    return f"chreisplus: Quelle {source_id} wieder in Ordnung", body
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_health_log.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/health_log.py core/tests/test_health_log.py
git commit -m "$(cat <<'EOF'
feat(core): debounce source-health mail copy

EOF
)"
```

---

### Task 4: PocketBase client, SMTP, and `log_source_run`

**Files:**
- Modify: `core/src/chreisplus/health_log.py`
- Modify: `core/tests/test_health_log.py`

**Interfaces:**
- Consumes: `decide_mail`, `failure_mail`, `recovery_mail`, `PreviousLauf`, `DEFAULT_ALERT_EMAIL` from Task 3
- Produces:
  - `@dataclass(frozen=True) class HttpResponse: status: int; body: str`
  - `class HttpTransport` with `request(self, method: str, url: str, headers: dict[str, str], body: bytes | None = None) -> HttpResponse`
  - `class UrllibTransport` default using `urllib.request`
  - `@dataclass(frozen=True) class HealthLogEnv: pb_url: str; pb_token: str; pb_collection: str; smtp_host: str | None; smtp_port: int | None; smtp_user: str | None; smtp_pass: str | None; smtp_from: str | None; alert_email: str; public_site: str | None` with `smtp_ready: bool`
  - `def read_health_log_env(environ: Mapping[str, str]) -> HealthLogEnv | None` — `None` when `PB_API_TOKEN` is missing/blank
  - `class QuellenLaeufeClient` with `latest(self, instance: str, source_id: str) -> PreviousLauf | None`, `create(self, payload: dict) -> str`, `mark_mail_sent(self, record_id: str, mail_kind: str) -> None`
  - `def send_smtp(env: HealthLogEnv, *, to: str, subject: str, body: str, smtp_send: Callable | None = None) -> None`
  - `def log_source_run(entry: dict, *, instance: str, gelaufen_am: str, source_name: str, source_url: str | None, last_ok_at: str | None, environ: Mapping[str, str] | None = None, transport: HttpTransport | None = None, smtp_send: Callable | None = None) -> list[dict]` — **never raises**; returns extra alerts

Env mapping:

- `PB_API_TOKEN` required to enable logging
- `PB_URL` default `http://127.0.0.1:8090`
- `PB_QUELLEN_LAEUFE_COLLECTION` default `quellen_laeufe`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `PIPELINE_ALERT_EMAIL` default `DEFAULT_ALERT_EMAIL`
- `CHREISPLUS_SITE` optional origin for diagnosis / Quellenverzeichnis links

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/test_health_log.py`:

```python
import json

from chreisplus.health_log import (
    HttpResponse,
    log_source_run,
    read_health_log_env,
)
from chreisplus.report import alert, source_report


class FakeTransport:
    def __init__(self, responses: list[HttpResponse]) -> None:
        self.responses = list(responses)
        self.calls: list[tuple[str, str, dict, bytes | None]] = []

    def request(self, method, url, headers, body=None):
        self.calls.append((method, url, headers, body))
        if not self.responses:
            raise RuntimeError(f"unexpected {method} {url}")
        return self.responses.pop(0)


def _entry(**kwargs):
    values = dict(
        id="orte",
        status="ok",
        health="fail",
        item_count=0,
        previous_item_count=8,
        errors=[{"message": "adapter timed out"}],
        alerts=[alert("source_failed", "alert")],
    )
    values.update(kwargs)
    return source_report(**values)


def test_read_health_log_env_none_without_token():
    assert read_health_log_env({}) is None
    assert read_health_log_env({"PB_API_TOKEN": "  "}) is None


def test_read_health_log_env_defaults():
    env = read_health_log_env({"PB_API_TOKEN": "tok"})
    assert env is not None
    assert env.pb_url == "http://127.0.0.1:8090"
    assert env.pb_collection == "quellen_laeufe"
    assert env.alert_email == "info@chreisplus.ch"
    assert env.smtp_ready is False


def test_log_source_run_skips_without_token():
    sent: list = []
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org",
        last_ok_at=None,
        environ={},
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert extra == []
    assert sent == []


def test_log_source_run_pb_down_does_not_mail():
    transport = FakeTransport([])
    sent: list = []

    def boom(method, url, headers, body=None):
        raise OSError("connection refused")

    transport.request = boom  # type: ignore[method-assign]
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org",
        last_ok_at="2026-08-28T12:00:00+02:00",
        environ={"PB_API_TOKEN": "tok", "SMTP_HOST": "mail.example", "SMTP_PORT": "587",
                 "SMTP_USER": "u", "SMTP_PASS": "p", "SMTP_FROM": "from@example.org"},
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent == []
    assert any(a["kind"] == "health_log_failed" and a["severity"] == "warn" for a in extra)


def test_log_source_run_first_fail_inserts_then_mails_then_patches():
    list_body = json.dumps({"items": []})
    create_body = json.dumps({"id": "rec1"})
    transport = FakeTransport(
        [
            HttpResponse(200, list_body),
            HttpResponse(200, create_body),
            HttpResponse(200, json.dumps({"id": "rec1"})),
        ]
    )
    sent: list = []
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org/programm",
        last_ok_at="2026-08-28T12:00:00+02:00",
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.infomaniak.com",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "noreply@example.org",
            "CHREISPLUS_SITE": "https://atlas.example",
        },
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert extra == []
    assert len(sent) == 1
    assert sent[0]["to"] == "info@chreisplus.ch"
    assert sent[0]["subject"] == "chreisplus: Quelle orte fehlgeschlagen"
    assert "https://atlas.example/de/" in sent[0]["body"]
    methods = [c[0] for c in transport.calls]
    assert methods == ["GET", "POST", "PATCH"]
    create_payload = json.loads(transport.calls[1][3].decode())
    assert create_payload["source_id"] == "orte"
    assert create_payload["instance"] == "beispiel-stadt"
    assert create_payload["health"] == "fail"
    assert create_payload["mail_sent"] is False
    assert "titel" not in json.dumps(create_payload)
    patch_payload = json.loads(transport.calls[2][3].decode())
    assert patch_payload == {"mail_sent": True, "mail_kind": "failure"}


def test_log_source_run_repeat_fail_does_not_mail():
    list_body = json.dumps({"items": [{"health": "fail", "mail_sent": True}]})
    create_body = json.dumps({"id": "rec2"})
    transport = FakeTransport(
        [HttpResponse(200, list_body), HttpResponse(200, create_body)]
    )
    sent: list = []
    log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={"PB_API_TOKEN": "tok"},
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent == []
    assert [c[0] for c in transport.calls] == ["GET", "POST"]


def test_log_source_run_smtp_failure_keeps_mail_sent_false():
    transport = FakeTransport(
        [
            HttpResponse(200, json.dumps({"items": []})),
            HttpResponse(200, json.dumps({"id": "rec1"})),
        ]
    )
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.example",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "from@example.org",
        },
        transport=transport,
        smtp_send=lambda **kw: (_ for _ in ()).throw(OSError("smtp down")),
    )
    assert any(a["kind"] == "health_mail_failed" for a in extra)
    assert [c[0] for c in transport.calls] == ["GET", "POST"]


def test_log_source_run_recovery_mails_when_ok_after_fail():
    transport = FakeTransport(
        [
            HttpResponse(200, json.dumps({"items": [{"health": "fail", "mail_sent": True}]})),
            HttpResponse(200, json.dumps({"id": "rec3"})),
            HttpResponse(200, "{}"),
        ]
    )
    sent: list = []
    log_source_run(
        _entry(health="ok", item_count=8, alerts=[], errors=[]),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.example",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "from@example.org",
        },
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent[0]["subject"] == "chreisplus: Quelle orte wieder in Ordnung"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_health_log.py::test_log_source_run_first_fail_inserts_then_mails_then_patches -v`

Expected: FAIL with `cannot import name 'log_source_run'`.

- [ ] **Step 3: Write minimal implementation**

Append to `core/src/chreisplus/health_log.py` (keep Task 3 functions). Include:

- `escapeFilterValue` equivalent: `value.replace("\\", "\\\\").replace('"', '\\"')`
- GET `{pb_url}/api/collections/{collection}/records?filter=instance = "..." && source_id = "..."&sort=-gelaufen_am&perPage=1` with `Authorization: {token}`
- POST same collection URL with JSON payload fields from the spec (`source_id`, `instance`, `gelaufen_am`, `status`, `health`, `item_count`, `previous_item_count`, `error_message` truncated to 2000 chars, `alerts`, `source_url`, `mail_sent: false`)
- PATCH `{recordsUrl}/{id}` with `{mail_sent: true, mail_kind}`
- `send_smtp`: if `env.smtp_port == 465` use `smtplib.SMTP_SSL`, else `SMTP` + `ehlo` + `starttls` + `ehlo` + `login` + `send_message`. `EmailMessage.set_content(body)` only.
- `log_source_run`: wrap everything in `try/except Exception` → `[alert("health_log_failed", "warn", message=str(exc))]`. If `read_health_log_env` is `None`, return `[]`. Sequence: latest → decide_mail → create → if kind: send_smtp then mark_mail_sent. SMTP errors → `health_mail_failed` and do not PATCH. Public URLs: if `public_site` set, `{site.rstrip("/")}/de/` and `{site.rstrip("/")}/de/quellen/`.
- `error_message` for the payload: `entry.get` first error message, else first alert message, else `None`.
- `UrllibTransport.request` must use `urllib.request.Request` directly, timeout 10s.

Do not put entity titles or documents in the payload.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_health_log.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/health_log.py core/tests/test_health_log.py
git commit -m "$(cat <<'EOF'
feat(core): log source runs to PocketBase and mail on fail transitions

EOF
)"
```

---

### Task 5: Call the logger from the runner without breaking dry-run or exit codes

**Files:**
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `log_source_run(entry, *, instance, gelaufen_am, source_name, source_url, last_ok_at) -> list[dict]` from Task 4
- Produces: `run()` calls the logger after each source when `dry_run` is false; extra alerts are merged into that source’s `alerts` before `build_report`; logger exceptions cannot escape

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/test_runner.py`:

```python
def test_dry_run_does_not_call_health_logger(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    called = []
    monkeypatch.setattr(
        "chreisplus.runner.log_source_run",
        lambda *args, **kwargs: called.append(1) or [],
    )
    run(instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW)
    assert called == []


def test_health_logger_exception_does_not_change_exit_or_files(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    def boom(*args, **kwargs):
        raise RuntimeError("pb down")

    monkeypatch.setattr("chreisplus.runner.log_source_run", boom)
    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    assert code == 0
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))
    src = source_by_id(report, "orte")
    assert any(a["kind"] == "health_log_failed" for a in src["alerts"])
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_runner.py::test_dry_run_does_not_call_health_logger core/tests/test_runner.py::test_health_logger_exception_does_not_change_exit_or_files -v`

Expected: FAIL (`AttributeError: module chreisplus.runner has no attribute log_source_run` or the dry-run test fails if you imported but still call it).

- [ ] **Step 3: Write minimal implementation**

In `runner.py`:

```python
from chreisplus.health_log import log_source_run
```

Add helper:

```python
def _attach_health_log(
    entry: dict,
    *,
    instance_dir: Path,
    dry_run: bool,
    now_iso: str,
    source_name: str,
    source_url: str | None,
) -> dict:
    if dry_run:
        return entry
    last_ok_at = load_source_runs(instance_dir).get(entry["id"])
    try:
        extra = log_source_run(
            entry,
            instance=instance_dir.name,
            gelaufen_am=now_iso,
            source_name=source_name,
            source_url=source_url,
            last_ok_at=last_ok_at,
        )
    except Exception as exc:  # noqa: BLE001
        extra = [alert("health_log_failed", "warn", message=str(exc))]
    if extra:
        entry["alerts"] = [*entry.get("alerts", []), *extra]
    return entry
```

In `run()`, after building each source entry (YAML failure and `_run_source` success), call `_attach_health_log`. For YAML failure use `source_name=path.stem`, `source_url=None`. For a loaded `Source` use `source.name` and `source.public_url or source.url`.

Call it **after** `_run_source` returns so `source_runs.json` already reflects ok/warn updates; on fail, `last_ok_at` is still the previous Stand.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_runner.py core/tests/test_cli.py core/tests/test_health_log.py core/tests/test_health.py -q`

Expected: PASS. `test_dry_run_does_not_change_bytes` still passes.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat(core): best-effort source-health log after each harvest

EOF
)"
```

---

### Task 6: PocketBase collection and 90-day prune

**Files:**
- Create: `core/pocketbase/pb_migrations/1789747200_quellen_laeufe.js`
- Create: `core/pocketbase/pb_hooks/quellen_laeufe.pb.js`
- Test: `core/web/test/quellen-laeufe-migration.test.ts`
- Modify: `core/pocketbase/README.md`

**Interfaces:**
- Consumes: collection field list from the spec §6
- Produces: collection `quellen_laeufe` with all API rules `null`; cron name `quellen-laeufe-prune` at `0 3 * * *` deleting rows whose `gelaufen_am` is older than 90 days

- [ ] **Step 1: Write the failing test**

Create `core/web/test/quellen-laeufe-migration.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

describe("quellen_laeufe migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1789747200_quellen_laeufe.js"),
    "utf8",
  );
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/quellen_laeufe.pb.js"),
    "utf8",
  );

  it("is admin-only and does not store content documents", () => {
    expect(source).toContain('name: "quellen_laeufe"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    expect(source).toContain('name: "source_id"');
    expect(source).toContain('name: "instance"');
    expect(source).toContain('name: "gelaufen_am"');
    expect(source).toContain('name: "status"');
    expect(source).toContain('name: "health"');
    expect(source).toContain('name: "item_count"');
    expect(source).toContain('name: "previous_item_count"');
    expect(source).toContain('name: "error_message"');
    expect(source).toContain('name: "alerts"');
    expect(source).toContain('name: "source_url"');
    expect(source).toContain('name: "mail_sent"');
    expect(source).toContain('name: "mail_kind"');
    expect(source).not.toMatch(/mail_sent[\s\S]{0,80}required:\s*true/);
    expect(source).not.toMatch(/item_count[\s\S]{0,80}required:\s*true/);
    expect(source).toContain('type: "json"');
    expect(source).toContain("idx_quellen_laeufe_source");
    expect(source).not.toContain("titel");
    expect(source).not.toContain("beschreibung");
  });

  it("prunes rows older than 90 days", () => {
    expect(hook).toContain('cronAdd("quellen-laeufe-prune"');
    expect(hook).toContain("0 3 * * *");
    expect(hook).toContain("90");
    expect(hook).toContain("quellen_laeufe");
    expect(hook).toContain("$app.delete");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/quellen-laeufe-migration.test.ts`

Expected: FAIL with `ENOENT` on the migration file.

- [ ] **Step 3: Write the migration and hook**

`core/pocketbase/pb_migrations/1789747200_quellen_laeufe.js` — follow the `abos` migration shape (`new Collection({ type: "base", ...})`, autodate `created`/`updated` with `system: true`, down handler deletes the collection). Select values: `status` → `ok`,`failed`,`skipped`; `health` → `ok`,`warn`,`fail`; `mail_kind` → `failure`,`recovery`. `source_url` type `text` max 2000. `error_message` text max 2000. Index:

```
"CREATE INDEX idx_quellen_laeufe_source ON quellen_laeufe (instance, source_id, gelaufen_am)"
```

`core/pocketbase/pb_hooks/quellen_laeufe.pb.js`:

```javascript
cronAdd("quellen-laeufe-prune", "0 3 * * *", () => {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 90);
  const cutoffIso = cutoff.toISOString();
  const records = $app.findRecordsByFilter(
    "quellen_laeufe",
    "gelaufen_am < {:cutoff}",
    "",
    500,
    0,
    { cutoff: cutoffIso },
  );
  records.forEach((record) => {
    $app.delete(record);
  });
});
```

In `core/pocketbase/README.md`, after the `abos` section, add a short `quellen_laeufe` paragraph: admin-only run log, no entity content, 90-day prune, written by the Python pipeline with `PB_API_TOKEN`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/quellen-laeufe-migration.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_migrations/1789747200_quellen_laeufe.js \
  core/pocketbase/pb_hooks/quellen_laeufe.pb.js \
  core/web/test/quellen-laeufe-migration.test.ts \
  core/pocketbase/README.md
git commit -m "$(cat <<'EOF'
feat(pb): add admin-only quellen_laeufe run log

EOF
)"
```

---

### Task 7: Diagnosis fallback UI

**Files:**
- Modify: `core/web/src/lib/types.ts`
- Modify: `core/web/src/lib/inventory.ts`
- Modify: `core/web/src/pages/de/index.astro`
- Modify: `core/web/test/inventory.test.ts`
- Modify: `core/web/test/diagnose-page.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/fixtures/mini-instance/state/run-report.json`

**Interfaces:**
- Consumes: `RunReport.sources` (each may include `health`, `item_count`)
- Produces:
  - `export type SourceHealthRow = { id: string; status: string; health: string | null; itemCount: number | null }`
  - `export function sourceHealthRows(report: RunReport): SourceHealthRow[]`
  - Diagnosis table caption `Quellen in diesem Lauf`; columns Quelle, Status, Health, Anzahl. Missing `health` renders `—`. Labels: `ok` → `ok`, `warn` → `Warnung`, `fail` → `Fehler`

- [ ] **Step 1: Write the failing tests**

In `core/web/test/inventory.test.ts` add:

```ts
import { sourceHealthRows } from "../src/lib/inventory";

it("maps source health rows and treats missing health as null", () => {
  const report = loadRunReport(mini);
  expect(report).not.toBeNull();
  const rows = sourceHealthRows(report!);
  expect(rows[0]).toEqual({
    id: "src-a",
    status: "ok",
    health: "ok",
    itemCount: 3,
  });
});
```

That requires the mini fixture to include `health` and `item_count`. Also add a unit case with a report object whose source omits `health` and expect `health: null`.

In `core/web/test/build-diagnosis.test.ts` inside `writes /de/ diagnosis HTML for the mini-instance`, after the `new` assertion, add:

```ts
      expect(html).toContain("Quellen in diesem Lauf");
      expect(html).toContain("src-a");
```

`buildWithGermanSeriesFixture` uses mini-instance — once the fixture has `health`, the table appears.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/inventory.test.ts test/diagnose-page.test.ts`

Expected: FAIL (`sourceHealthRows` is not exported).

- [ ] **Step 3: Write minimal implementation**

Update mini `run-report.json` source object with `"health": "ok", "item_count": 3, "previous_item_count": 0`.

In `types.ts` you may leave `sources: unknown[]`. Implement `sourceHealthRows` in `inventory.ts` by reading each source object: `id` and `status` as strings; `health` only if it is `"ok"|"warn"|"fail"` else `null`; `itemCount` only if `item_count` is a number.

In `index.astro`, when `report !== null`, after the counts table render a second table from `sourceHealthRows(report)`. Health cell: `row.health === "fail" ? "Fehler" : row.health === "warn" ? "Warnung" : row.health === "ok" ? "ok" : "—"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/inventory.test.ts test/diagnose-page.test.ts test/build-diagnosis.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/types.ts core/web/src/lib/inventory.ts \
  core/web/src/pages/de/index.astro core/web/test/inventory.test.ts \
  core/web/test/diagnose-page.test.ts core/web/test/build-diagnosis.test.ts \
  core/web/test/fixtures/mini-instance/state/run-report.json
git commit -m "$(cat <<'EOF'
feat(web): show per-source harvest health on diagnosis

EOF
)"
```

---

### Task 8: Operator docs

**Files:**
- Modify: `docs/ARCHITEKTUR.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: env names from Task 4
- Produces: documented optional pipeline env; PocketBase described as meldungen, abos, **and** `quellen_laeufe`

- [ ] **Step 1: Write the failing check**

There is no new runtime test. Edit the docs in step 3; step 4 greps the committed wording.

- [ ] **Step 2: (intentionally empty — docs have no failing unit test)**

Skip. Do not invent a test file that only greps README unless the repo already does that for this paragraph. `core/web/test/abo-deploy.test.ts` already greps the root README for `run-report.json`. Add one assertion there:

```ts
    expect(rootReadme).toMatch(/PIPELINE_ALERT_EMAIL/);
    expect(rootReadme).toMatch(/quellen_laeufe/);
```

Run: `cd core/web && npm test -- test/abo-deploy.test.ts`

Expected: FAIL on `PIPELINE_ALERT_EMAIL`.

- [ ] **Step 3: Write the docs**

In `docs/ARCHITEKTUR.md` replace the PocketBase sentence with: PocketBase (`/pb/`) holds Meldungen, Abos, and the pipeline run log `quellen_laeufe`; entity data and the public site stay file-based.

In root `README.md` deployment env list, add a **Pipeline-Lauf** bullet (the Python process, not Node):

- `PB_API_TOKEN` and optional `PB_URL` — if the token is unset, the run log is skipped
- `SMTP_*` same as Node when mail should send
- `PIPELINE_ALERT_EMAIL` (default `info@chreisplus.ch`)
- `CHREISPLUS_SITE` for diagnosis / Quellenverzeichnis links in the mail

State clearly: missing token is silent in CI; a set token with an unreachable PocketBase must not fail the harvest (warn in `run-report.json`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/abo-deploy.test.ts`

Expected: PASS.

Also run: `uv run --project core pytest core/tests/test_health.py core/tests/test_health_log.py core/tests/test_runner.py core/tests/test_cli.py -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/ARCHITEKTUR.md README.md core/web/test/abo-deploy.test.ts
git commit -m "$(cat <<'EOF'
docs: document pipeline source-health logging env

EOF
)"
```

---

## Self-review

**Spec coverage**

| Spec section | Task |
|--------------|------|
| §4 health model, thresholds, extra alerts | 1 |
| §4.1 drop delete suppression, `source_runs` on fail | 2 |
| §4.5 dry-run classifies, no PB/mail | 2 + 5 |
| §5 Python in-process, no robots HTTP | 4–5 |
| §6 collection, rules, retention | 6 |
| §7 mail copy, debounce, retry, PB-down no mail | 3–4 |
| §4.5 / §7 break-glass, exit code | 5 |
| §8 stale data | none (explicit non-goal) |
| §9 repair | operator docs in spec; not code |
| Diagnosis fallback | 7 |
| Operator env | 8 |

**Placeholder scan:** no TBD/TODO/implement later in tasks.

**Type consistency:** `HealthDecision`, `PreviousLauf`, `log_source_run`, `HttpTransport.request`, `decide_mail` return values `"failure"` | `"recovery"` | `None` are reused with the same names from Task 1 through Task 5.
