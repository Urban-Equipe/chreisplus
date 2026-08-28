from __future__ import annotations

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeout
from datetime import datetime, timezone
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.due import is_due
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import Source
from chreisplus.report import alert, build_report, dumps_report, exit_code, source_report
from chreisplus.store.canonical import (
    delete_missing,
    load_index,
    load_last_seen,
    upsert,
    write_last_seen,
)
from chreisplus.store.identity import upsert_key
from chreisplus.store.paths import source_dir
from chreisplus.store.serialize import write_json
from chreisplus.transform.mapping import get_by_dotted_path
from chreisplus.transform.pipeline import TransformError, transform_record

ADAPTER_TIMEOUT_S = 30
SOURCE_RUNS_PATH = Path("state") / "source_runs.json"
RUN_REPORT_PATH = Path("state") / "run-report.json"


def load_source_runs(instance_dir: Path) -> dict[str, str]:
    path = instance_dir / SOURCE_RUNS_PATH
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(k): str(v) for k, v in data.items()}


def write_source_runs(instance_dir: Path, data: dict[str, str]) -> None:
    write_json(instance_dir / SOURCE_RUNS_PATH, dict(data))


def run(
    instance_dir: Path,
    *,
    fixtures_dir: Path,
    force: bool = False,
    dry_run: bool = False,
    now: datetime | None = None,
) -> tuple[int, dict]:
    started = time.perf_counter()
    if now is None:
        now = datetime.now(timezone.utc)
    now_iso = now.isoformat()

    entries: list[dict] = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        try:
            source = load_quelle_file(path)
        except Exception as exc:
            entries.append(
                source_report(
                    id=path.stem,
                    status="failed",
                    errors=[{"message": str(exc)}],
                )
            )
            continue
        entries.append(
            _run_source(
                instance_dir,
                source,
                fixtures_dir=fixtures_dir,
                force=force,
                dry_run=dry_run,
                now=now,
                now_iso=now_iso,
            )
        )

    report = build_report(entries, time.perf_counter() - started)
    if dry_run:
        sys.stdout.write(dumps_report(report))
    else:
        write_json(instance_dir / RUN_REPORT_PATH, report)

    return exit_code(entries), report


def _run_source(
    instance_dir: Path,
    source: Source,
    *,
    fixtures_dir: Path,
    force: bool,
    dry_run: bool,
    now: datetime,
    now_iso: str,
) -> dict:
    if not source.aktiv:
        return source_report(id=source.id, status="skipped", skip_reason="inactive")

    if not force:
        last_success = _parse_last_success(load_source_runs(instance_dir).get(source.id))
        if not is_due(source.frequenz, last_success, now):
            return source_report(id=source.id, status="skipped", skip_reason="not due")

    had_files = _had_entity_files(instance_dir, source)
    try:
        raw = _fetch_with_timeout(source, fixtures_dir)
    except Exception as exc:
        return source_report(
            id=source.id,
            status="failed",
            errors=[{"message": str(exc)}],
            alerts=[alert("source_failed", "alert")],
        )

    new = 0
    changed = 0
    removed = 0
    errors: list[dict] = []
    alerts: list[dict] = []
    observed: set[str] = set()
    last_seen_keys: list[str] = []

    for rec in raw:
        raw_id = get_by_dotted_path(rec, source.external_id_path)
        if raw_id is not None:
            observed.add(upsert_key(source.id, str(raw_id)))
        try:
            result = transform_record(rec, source, instance_dir, now_iso=now_iso)
        except Exception as exc:
            errors.append({"external_id": upsert_key(source.id, str(raw_id)) if raw_id is not None else None, "message": str(exc)})
            continue
        if isinstance(result, TransformError):
            errors.append(
                {
                    "external_id": result.external_id,
                    "fields": result.fields,
                    "message": result.message,
                }
            )
            continue
        outcome = _upsert(instance_dir, result, source.entitaet, source.id, dry_run=dry_run)
        if outcome in {"new", "changed", "skipped_manual"}:
            last_seen_keys.append(result["external_id"])
        if outcome == "new":
            new += 1
        elif outcome == "changed":
            changed += 1

    org_doc = _organisation_doc(source, now_iso)
    org_outcome = _upsert(instance_dir, org_doc, "organisation", source.id, dry_run=dry_run)
    if org_outcome in {"new", "changed", "skipped_manual"}:
        last_seen_keys.append(org_doc["external_id"])

    if raw:
        removed = _delete_missing(
            instance_dir,
            source.entitaet,
            source.id,
            observed,
            dry_run=dry_run,
        )
    else:
        severity = "alert" if had_files else "warn"
        alerts.append(alert("zero_records", severity))

    if not dry_run:
        last_seen = load_last_seen(instance_dir)
        for key in last_seen_keys:
            last_seen[key] = now_iso
        write_last_seen(instance_dir, last_seen)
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
    )


def _fetch_with_timeout(source: Source, fixtures_dir: Path) -> list[dict]:
    executor = ThreadPoolExecutor(max_workers=1)
    try:
        future = executor.submit(fetch, source, fixtures_dir)
        return future.result(timeout=ADAPTER_TIMEOUT_S)
    except FuturesTimeout as exc:
        raise TimeoutError(
            f"adapter {source.adapter!r} timed out after {ADAPTER_TIMEOUT_S}s"
        ) from exc
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


def _had_entity_files(instance_dir: Path, source: Source) -> bool:
    folder = source_dir(instance_dir, source.entitaet, source.id)
    if not folder.is_dir():
        return False
    if source.entitaet == "organisation":
        return (folder / f"{source.id}.json").is_file()
    return any(folder.glob("*.json"))


def _parse_last_success(raw: str | None) -> datetime | None:
    if not raw:
        return None
    return datetime.fromisoformat(raw)


def _organisation_doc(source: Source, now_iso: str) -> dict:
    org = source.organisation
    return {
        "id": f"og_{source.id}",
        "slug": source.id,
        "external_id": upsert_key(source.id, source.id),
        "source": source.id,
        "source_url": source.url,
        "first_seen": now_iso,
        "manuell_bearbeitet": False,
        "lizenz": source.lizenz,
        "name": org["name"],
        "website": org.get("website"),
    }


def _upsert(
    instance_dir: Path,
    doc: dict,
    entitaet: str,
    source_id: str,
    *,
    dry_run: bool,
) -> str:
    if dry_run:
        return _simulate_upsert(instance_dir, doc, entitaet, source_id)
    return upsert(instance_dir, doc, entitaet, source_id)


def _simulate_upsert(instance_dir: Path, doc: dict, entitaet: str, source_id: str) -> str:
    index = load_index(instance_dir, entitaet, source_id)
    existing_path = index.get(doc["external_id"])
    if existing_path is None:
        return "new"
    existing = json.loads(existing_path.read_text(encoding="utf-8"))
    if existing.get("manuell_bearbeitet"):
        return "skipped_manual"
    return "changed"


def _delete_missing(
    instance_dir: Path,
    entitaet: str,
    source_id: str,
    observed_keys: set[str],
    *,
    dry_run: bool,
) -> int:
    if dry_run:
        index = load_index(instance_dir, entitaet, source_id)
        return sum(1 for key in index if key not in observed_keys)
    return len(delete_missing(instance_dir, entitaet, source_id, observed_keys))
