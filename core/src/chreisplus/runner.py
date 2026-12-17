from __future__ import annotations

import json
import math
import os
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor, wait
from concurrent.futures import TimeoutError as FuturesTimeout
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

from chreisplus.adapters.crawl import FollowPrior, follow_selectors_hash
from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import (
    FetchWatch,
    HttpConfig,
    bind_watch,
    load_http_config,
)
from chreisplus.adapters.registry import fetch_batch
from chreisplus.adapters.result import AdapterBatch
from chreisplus.geo.geocode import (
    Geocoder,
    GeoLookup,
    apply_geocode,
    normalize_address_key,
)
from chreisplus.geo.geocode_cache import build_production_geocoder
from chreisplus.geo.quartier import assign_quartier
from chreisplus.health import classify_source_health
from chreisplus.health_log import log_source_run
from chreisplus.hervorhebungen import sync_hervorhebungen
from chreisplus.issues import RecordIssue
from chreisplus.media.http_images import prepare_http_images
from chreisplus.media.local_fotos import overlay_local_fotos
from chreisplus.media.static_images import prepare_static_images
from chreisplus.media.zip_images import (
    PreparedMedia,
    coerce_record_key,
    prepare_zip_images,
)
from chreisplus.quellen_aktiv import sync_quellen_aktiv
from chreisplus.register.due import is_due
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import (
    HttpImagesMediaConfig,
    MediaConfig,
    Source,
    StaticImageMediaConfig,
)
from chreisplus.report import (
    alert,
    build_report,
    dumps_report,
    exit_code,
    source_report,
)
from chreisplus.store.canonical import (
    delete_missing,
    load_index,
    load_last_seen,
    upsert,
    write_last_seen,
)
from chreisplus.store.dedup import (
    apply_dedup,
    drop_source_members,
    load_cluster_rows,
    load_members,
    put_member,
    write_members,
)
from chreisplus.store.identity import upsert_key
from chreisplus.store.paths import FOLDER, source_dir
from chreisplus.store.serialize import dumps, write_json
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.mapping import get_by_dotted_path
from chreisplus.transform.pipeline import (
    DATE_RAW_KEYS,
    TransformError,
    transform_record,
)
from chreisplus.transform.source_geo import drop_records_outside_bounds
from chreisplus.transform.validate import validate_entity
from chreisplus.transform.veranstalter import VeranstalterResolver

# A source fails once no response data has arrived for this long. A crawl that
# keeps receiving pages runs on; a host that goes quiet fails quickly and is
# tried again on the next run. It sits above one HTTP read timeout (30 s), so a
# single slow request surfaces as its own error first.
ADAPTER_TIMEOUT_S = 60
# Safety net for a fetch that keeps receiving answers but never ends, such as a
# pager that requests the same page again and again.
ADAPTER_CAP_S = 1800
# A media archive is a bulk download, not a record batch: the Zurich playground
# photo archive alone is around 105 MB, so it gets a wider budget than the
# adapter instead of sharing one.
MEDIA_TIMEOUT_S = 60
SOURCE_RUNS_PATH = Path("state") / "source_runs.json"
FOLLOW_FINGERPRINTS_PATH = Path("state") / "follow_fingerprints.json"
RUN_REPORT_PATH = Path("state") / "run-report.json"
GEO_REQUIRED_UNRESOLVED = "geo required: source resolved no usable coordinates"

MEDIA_NONE = "none"
MEDIA_UPDATED = "updated"
MEDIA_PRESERVED = "preserved"
MEDIA_COUNTERS = ("matched", "selected", "missing", "orphaned", "invalid")


def load_source_runs(instance_dir: Path) -> dict[str, str]:
    path = instance_dir / SOURCE_RUNS_PATH
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(k): str(v) for k, v in data.items()}


def write_source_runs(instance_dir: Path, data: dict[str, str]) -> None:
    write_json(instance_dir / SOURCE_RUNS_PATH, dict(data))


def load_follow_fingerprints(instance_dir: Path) -> dict[str, dict[str, dict]]:
    path = instance_dir / FOLLOW_FINGERPRINTS_PATH
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("invalid follow fingerprints") from exc
    if not isinstance(data, dict):
        raise ValueError("invalid follow fingerprints")  # noqa: TRY004
    out: dict[str, dict[str, dict]] = {}
    for source_id, records in data.items():
        if not isinstance(source_id, str) or not isinstance(records, dict):
            raise ValueError("invalid follow fingerprints")  # noqa: TRY004
        inner: dict[str, dict] = {}
        for key, row in records.items():
            if (
                not isinstance(key, str)
                or not isinstance(row, dict)
                or not isinstance(row.get("fingerprint"), str)
                or not isinstance(row.get("followed"), bool)
            ):
                raise ValueError("invalid follow fingerprints")  # noqa: TRY004
            inner[key] = row
        out[source_id] = inner
    return out


def _skip_all_pocketbase_unavailable(
    instance_dir: Path, started: float, dry_run: bool
) -> tuple[int, dict]:
    entries = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        entries.append(
            source_report(
                id=path.stem,
                status="skipped",
                skip_reason="pocketbase unavailable",
            )
        )
    report = build_report(entries, time.perf_counter() - started)
    if dry_run:
        sys.stdout.write(dumps_report(report))
    else:
        write_json(instance_dir / RUN_REPORT_PATH, report)
    return 1, report


def run(
    instance_dir: Path,
    *,
    fixtures_dir: Path,
    force: bool = False,
    dry_run: bool = False,
    now: datetime | None = None,
    geocoder: Geocoder | None = None,
    live_geocode: bool = False,
) -> tuple[int, dict]:
    started = time.perf_counter()
    if now is None:
        now = datetime.now(UTC)
    now_iso = now.isoformat()
    http_config = load_http_config(instance_dir)
    if geocoder is None and live_geocode:
        geocoder = build_production_geocoder(instance_dir, http_config, now)

    sync = sync_quellen_aktiv(instance_dir, dry_run=dry_run)
    if not sync.ok:
        return _skip_all_pocketbase_unavailable(instance_dir, started, dry_run)

    highlights = sync_hervorhebungen(instance_dir, dry_run=dry_run, now=now)
    if not highlights.ok:
        return _skip_all_pocketbase_unavailable(instance_dir, started, dry_run)

    members = load_members(instance_dir)
    cluster_rows = load_cluster_rows(instance_dir)
    hold_published: set[str] = set()
    entries: list[dict] = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        try:
            source = load_quelle_file(path)
        except Exception as exc:  # noqa: BLE001
            entries.append(
                _attach_health_log(
                    source_report(
                        id=path.stem,
                        status="failed",
                        errors=[{"message": str(exc)}],
                        health="fail",
                    ),
                    instance_dir=instance_dir,
                    dry_run=dry_run,
                    now_iso=now_iso,
                    source_name=path.stem,
                    source_url=None,
                )
            )
            continue
        entries.append(
            _attach_health_log(
                _run_source(
                    instance_dir,
                    source,
                    fixtures_dir=fixtures_dir,
                    force=force,
                    dry_run=dry_run,
                    now=now,
                    now_iso=now_iso,
                    http=http_config,
                    aktiv_map=sync.aktiv,
                    members=members,
                    cluster_rows=cluster_rows,
                    hold_published=hold_published,
                    geocoder=geocoder,
                ),
                instance_dir=instance_dir,
                dry_run=dry_run,
                now_iso=now_iso,
                source_name=source.name,
                source_url=source.public_url or source.url,
            )
        )

    if not dry_run:
        write_members(instance_dir, members)
    last_seen = load_last_seen(instance_dir)
    dedup_members = {k: dict(v) for k, v in members.items()} if dry_run else members
    dedup_report, dedup_alerts = apply_dedup(
        instance_dir,
        dedup_members,
        dry_run=dry_run,
        last_seen=last_seen,
        allowed_kategorien=load_kategorien(instance_dir),
        hold_published=hold_published,
    )
    if not dry_run:
        write_last_seen(instance_dir, last_seen)
    report = build_report(
        entries,
        time.perf_counter() - started,
        dedup=dedup_report,
    )
    report["alerts"] = [
        *report["alerts"],
        *dedup_alerts,
        *unknown_treffpunkt_alerts(instance_dir),
    ]
    if dry_run:
        sys.stdout.write(dumps_report(report))
    else:
        write_json(instance_dir / RUN_REPORT_PATH, report)

    return exit_code(entries), report


def unknown_treffpunkt_alerts(instance_dir: Path) -> list[dict]:
    """Warn about published documents that name a Treffpunkt no source publishes.

    A source may name a Treffpunkt by its id (``treffpunkt_id: {const: …}``).
    When that Treffpunkt is renamed or dropped, the link would break silently.
    Runs after dedup, which moves links from merged Treffpunkte to the one kept.
    """
    data = instance_dir / "data"
    known = {path.stem for path in (data / FOLDER["treffpunkt"]).glob("*/*.json")}
    unknown: dict[tuple[str, str], list[str]] = {}
    for entitaet in ("aktivitaet", "ressource"):
        for path in sorted((data / FOLDER[entitaet]).glob("*/*.json")):
            try:
                doc = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            treffpunkt_id = doc.get("treffpunkt_id")
            if isinstance(treffpunkt_id, str) and treffpunkt_id not in known:
                key = (path.parent.name, treffpunkt_id)
                unknown.setdefault(key, []).append(str(doc.get("external_id")))
    return [
        alert(
            "treffpunkt_unbekannt",
            "warn",
            source=source_id,
            treffpunkt_id=treffpunkt_id,
            external_id=external_ids,
            message=f"{source_id} verweist auf {treffpunkt_id}, das keine Quelle "
            f"veröffentlicht (Einträge: {len(external_ids)})",
        )
        for (source_id, treffpunkt_id), external_ids in sorted(unknown.items())
    ]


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


def _load_existing(entity_index: dict[str, Path], external_id: str) -> dict | None:
    path = entity_index.get(external_id)
    if path is None:
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _note_geocode(
    counts: dict[str, int] | None, lookup: GeoLookup | None
) -> dict[str, int] | None:
    if lookup is None:
        return counts
    if lookup.kind not in {"hit", "miss", "ambiguous", "implausible", "error"}:
        return counts
    if counts is None:
        counts = {
            "hit": 0,
            "miss": 0,
            "ambiguous": 0,
            "implausible": 0,
            "error": 0,
            "cache_hit": 0,
        }
    counts[lookup.kind] += 1
    if lookup.from_cache:
        counts["cache_hit"] += 1
    return counts


def _run_source(
    instance_dir: Path,
    source: Source,
    *,
    fixtures_dir: Path,
    force: bool,
    dry_run: bool,
    now: datetime,
    now_iso: str,
    http: HttpConfig | None,
    aktiv_map: dict[str, bool],
    members: dict[str, dict],
    cluster_rows: list[dict],
    hold_published: set[str],
    geocoder: Geocoder | None = None,
) -> dict:
    geo = {"resolved": 0, "unresolved": 0} if source.geo is not None else None
    previous_count = _entity_file_count(instance_dir, source)
    if not aktiv_map.get(source.id, source.aktiv):
        return source_report(
            id=source.id,
            status="skipped",
            skip_reason="inactive",
            geo=geo,
            media=_idle_media(source),
            health="ok",
            item_count=0,
            previous_item_count=previous_count,
        )

    if not force:
        last_success = _parse_last_success(
            load_source_runs(instance_dir).get(source.id)
        )
        if not is_due(source.frequenz, last_success, now):
            return source_report(
                id=source.id,
                status="skipped",
                skip_reason="not due",
                geo=geo,
                media=_idle_media(source),
                health="ok",
                item_count=0,
                previous_item_count=previous_count,
            )
    entity_index = load_index(instance_dir, source.entitaet, source.id)
    follow_prior: dict[str, FollowPrior] | None = None
    if source.follow is not None and not source.follow.refetch:
        try:
            all_fingerprints = load_follow_fingerprints(instance_dir)
        except ValueError as exc:
            return source_report(
                id=source.id,
                status="failed",
                errors=[{"message": str(exc)}],
                alerts=[alert("source_failed", "alert")],
                geo=geo,
                media=_idle_media(source),
                health="fail",
                item_count=0,
                previous_item_count=previous_count,
            )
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
    try:
        batch = _fetch_with_timeout(source, fixtures_dir, http, follow_prior, now)
    except Exception as exc:  # noqa: BLE001
        return source_report(
            id=source.id,
            status="failed",
            errors=[{"message": str(exc)}],
            alerts=[alert("source_failed", "alert")],
            geo=geo,
            media=_idle_media(source),
            health="fail",
            item_count=0,
            previous_item_count=previous_count,
        )

    specific_geo_issue_ids = {
        issue.external_id
        for issue in batch.issues
        if _is_specific_geo_enrichment_issue(issue, source)
        and issue.external_id is not None
    }
    adapter_alerts = [
        _issue_alert(issue)
        for issue in batch.issues
        if not _is_redundant_geo_enrichment_missing(issue, source)
    ]
    if source.entitaet == "organisation" and len(batch.records) > 1:
        return source_report(
            id=source.id,
            status="failed",
            errors=[
                {
                    "message": (
                        "organisation source returned more than one record; "
                        "layout is one file per source"
                    )
                }
            ],
            alerts=[*adapter_alerts, alert("source_failed", "alert")],
            geo=geo,
            media=_idle_media(source),
            health="fail",
            item_count=0,
            previous_item_count=previous_count,
        )

    if source.geo is not None and source.geo.drop_outside:
        batch.records = drop_records_outside_bounds(batch.records, source)
    if source.exclude_ids:
        batch.records = [
            rec
            for rec in batch.records
            if _usable_external_id(rec, source) not in source.exclude_ids
        ]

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
    if media.status != MEDIA_PRESERVED:
        overlaid = overlay_local_fotos(
            batch.records, source, instance_dir, media.prepared
        )
        if overlaid is not None:
            media.prepared = overlaid
            media.configured = True
            media.status = MEDIA_UPDATED
    try:
        return _import_batch(
            instance_dir,
            source,
            batch,
            alerts=[*adapter_alerts, *media_alerts],
            specific_geo_issue_ids=specific_geo_issue_ids,
            entity_index=entity_index,
            media=media,
            geo=geo,
            previous_count=previous_count,
            dry_run=dry_run,
            now_iso=now_iso,
            members=members,
            cluster_rows=cluster_rows,
            hold_published=hold_published,
            geocoder=geocoder,
        )
    finally:
        media.cleanup()
        if dry_run and media.configured:
            _drop_empty_media_dirs(instance_dir)


def _import_batch(
    instance_dir: Path,
    source: Source,
    batch: AdapterBatch,
    *,
    alerts: list[dict],
    specific_geo_issue_ids: set[str],
    entity_index: dict[str, Path],
    media: _MediaRun,
    geo: dict[str, int] | None,
    previous_count: int,
    dry_run: bool,
    now_iso: str,
    members: dict[str, dict],
    cluster_rows: list[dict],
    hold_published: set[str],
    geocoder: Geocoder | None = None,
) -> dict:
    new = 0
    changed = 0
    removed = 0
    errors: list[dict] = []
    observed: set[str] = set()
    last_seen_keys: list[str] = []
    seen_outcomes = {"new", "changed", "skipped_manual", "unchanged"}
    documents: list[dict] = []
    geocode_counts: dict[str, int] | None = None
    veranstalter = (
        VeranstalterResolver.load(source, instance_dir, now_iso)
        if source.entitaet == "aktivitaet"
        else None
    )
    conducting_org_index = (
        load_index(instance_dir, "organisation", source.id)
        if veranstalter is not None
        else None
    )
    pending_conducting_orgs: dict[str, dict] = {}

    _hold_zero_selection_media(
        media, entity_index, alerts, has_records=bool(batch.records), source=source
    )

    for rec in batch.records:
        raw_id = _usable_external_id(rec, source)
        if raw_id is None:
            errors.append(
                {
                    "external_id": None,
                    "fields": ["external_id"],
                    "message": "missing external id",
                }
            )
            continue
        external_id = upsert_key(source.id, raw_id)
        observed.add(external_id)
        _inject_preserved_bilder(rec, external_id, media)
        existing = None
        record_geocoder = geocoder
        try:
            existing = _load_existing(entity_index, external_id)
            if isinstance(existing, dict) and existing.get("manuell_bearbeitet"):
                record_geocoder = None
            result = transform_record(
                rec,
                source,
                instance_dir,
                now_iso=now_iso,
                geocoder=record_geocoder,
                carried_termine=_carried_termine(
                    source, external_id, batch.skipped_follow, existing
                ),
            )
        except Exception as exc:  # noqa: BLE001
            errors.append(
                {
                    "external_id": external_id,
                    "message": str(exc),
                }
            )
            _keep_existing_member(members, existing, hold_published, cluster_rows)
            continue
        if isinstance(result, TransformError):
            errors.append(
                {
                    "external_id": result.external_id,
                    "fields": result.fields,
                    "message": result.message,
                }
            )
            _keep_existing_member(members, existing, hold_published, cluster_rows)
            continue
        geocode_counts = _note_geocode(geocode_counts, result.geocode)
        alerts.extend(
            _issue_alert(issue)
            for issue in result.issues
            if not (
                issue.kind == "geo_missing"
                and issue.external_id in specific_geo_issue_ids
            )
        )
        document = result.document
        if veranstalter is not None:
            document, org_docs = veranstalter.apply_to_document(rec, document)
            for org_doc in org_docs:
                org_errors = validate_entity(
                    org_doc, "organisation", load_kategorien(instance_dir)
                )
                if org_errors:
                    errors.append(
                        {
                            "external_id": org_doc.get("external_id"),
                            "fields": org_errors,
                            "message": "; ".join(org_errors),
                        }
                    )
                else:
                    key = org_doc.get("external_id")
                    if isinstance(key, str):
                        pending_conducting_orgs[key] = org_doc
        _keep_stored_geo(document, existing, result.geocode)
        if external_id in batch.skipped_follow and existing is not None:
            _carry_follow_fields(document, existing, source)
        if geo is not None:
            resolved = _finite_geo(document)
            geo["resolved"] += int(resolved)
            geo["unresolved"] += int(not resolved)
            if source.geo is not None and source.geo.drop_outside and not resolved:
                observed.discard(external_id)
                continue
        documents.append(document)

    if _geo_required_without_resolution(source, geo):
        media.discard()
        return source_report(
            id=source.id,
            status="failed",
            errors=[*errors, {"message": GEO_REQUIRED_UNRESOLVED}],
            alerts=[*alerts, alert("source_failed", "alert")],
            geo=geo,
            media=media.report(),
            geocode=geocode_counts,
            health="fail",
            item_count=len(observed),
            previous_item_count=previous_count,
        )

    decision = classify_source_health(
        status="ok",
        alerts=alerts,
        errors=errors,
        observed_count=len(observed),
        previous_item_count=previous_count,
    )

    if not observed and media.status == MEDIA_UPDATED:
        media.hold()
        alerts.append(
            alert(
                "media_preserved",
                "warn",
                message=(
                    "zero records: kept the existing image stock because "
                    "entity deletion is suppressed"
                ),
            )
        )
    elif decision.suppress_deletes and media.status == MEDIA_UPDATED:
        media.hold()
        media.preserve_stock = True
        alerts.append(
            alert(
                "media_preserved",
                "warn",
                message=(
                    "item count drop: kept the existing image stock because "
                    "entity deletion is suppressed"
                ),
            )
        )

    if media.preserve_stock:
        _drop_unpublished_bilder(documents, entity_index)

    publish_error = _publish_media(
        instance_dir,
        source,
        media,
        observed,
        written={document["external_id"] for document in documents},
        index=entity_index,
        dry_run=dry_run,
        prunes_removed=(
            bool(observed)
            and source.entitaet != "organisation"
            and not decision.suppress_deletes
        ),
    )
    if publish_error is not None:
        alerts.append(alert("media_failed", "warn", message=publish_error))
        _drop_unpublished_bilder(documents, entity_index)

    for document in documents:
        existing = _load_existing(entity_index, document["external_id"])
        to_store = document
        if isinstance(existing, dict) and existing.get("manuell_bearbeitet"):
            to_store = existing
        put_member(members, to_store, existing if isinstance(existing, dict) else None)
        key = document["external_id"]
        if _skip_entity_upsert(cluster_rows, key, to_store):
            last_seen_keys.append(key)
            continue
        outcome = _upsert(
            instance_dir,
            document,
            source.entitaet,
            source.id,
            dry_run=dry_run,
            index=entity_index,
        )
        if outcome in seen_outcomes:
            last_seen_keys.append(document["external_id"])
        if outcome == "new":
            new += 1
        elif outcome == "changed":
            changed += 1

    if conducting_org_index is not None and pending_conducting_orgs:
        for org_doc in pending_conducting_orgs.values():
            org_outcome = _upsert(
                instance_dir,
                org_doc,
                "organisation",
                source.id,
                dry_run=dry_run,
                index=conducting_org_index,
            )
            if org_outcome in seen_outcomes:
                last_seen_keys.append(org_doc["external_id"])

    if source.entitaet != "organisation":
        org_index = load_index(instance_dir, "organisation", source.id)
        org_external_id = upsert_key(source.id, source.id)
        existing_org = _load_existing(org_index, org_external_id)
        org_geocoder = geocoder
        if isinstance(existing_org, dict) and existing_org.get("manuell_bearbeitet"):
            org_geocoder = None
        org_doc, org_lookup, org_issues = _organisation_doc(
            source,
            instance_dir,
            now_iso,
            geocoder=org_geocoder,
            existing=existing_org,
        )
        geocode_counts = _note_geocode(geocode_counts, org_lookup)
        alerts.extend(_issue_alert(issue) for issue in org_issues)
        org_errors = validate_entity(
            org_doc, "organisation", load_kategorien(instance_dir)
        )
        if org_errors:
            errors.append(
                {
                    "external_id": org_doc.get("external_id"),
                    "fields": org_errors,
                    "message": "; ".join(org_errors),
                }
            )
        else:
            org_outcome = _upsert(
                instance_dir,
                org_doc,
                "organisation",
                source.id,
                dry_run=dry_run,
                index=org_index,
            )
            if org_outcome in seen_outcomes:
                last_seen_keys.append(org_doc["external_id"])

    if not observed:
        severity = "alert" if previous_count > 0 else "warn"
        alerts.append(alert("zero_records", severity))

    decision = classify_source_health(
        status="ok",
        alerts=alerts,
        errors=errors,
        observed_count=len(observed),
        previous_item_count=previous_count,
    )
    alerts.extend(decision.extra_alerts)

    if observed and not decision.suppress_deletes:
        drop_source_members(members, source.id, observed)

    if observed and source.entitaet != "organisation" and not decision.suppress_deletes:
        removed = _delete_missing(
            instance_dir,
            source.entitaet,
            source.id,
            observed,
            dry_run=dry_run,
            index=entity_index,
        )
        removed += _delete_retired_entities(instance_dir, source, dry_run=dry_run)

    if not dry_run:
        last_seen = load_last_seen(instance_dir)
        for key in last_seen_keys:
            last_seen[key] = now_iso
        write_last_seen(instance_dir, last_seen)
        if decision.health in {"ok", "warn"}:
            runs = load_source_runs(instance_dir)
            runs[source.id] = now_iso
            write_source_runs(instance_dir, runs)
        if source.follow is not None:
            merged = load_follow_fingerprints(instance_dir)
            current = dict(merged.get(source.id, {}))
            if observed and not decision.suppress_deletes:
                for key in list(current):
                    if key not in observed:
                        del current[key]
            media_committed = (not media.configured) or media.status == MEDIA_UPDATED
            if media_committed:
                config_hash = follow_selectors_hash(source.follow)
                for key, fingerprint in batch.followed_ok.items():
                    current[key] = {
                        "fingerprint": fingerprint,
                        "followed": True,
                        "selectors_hash": config_hash,
                    }
            merged[source.id] = current
            write_json(instance_dir / FOLLOW_FINGERPRINTS_PATH, merged)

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
        geocode=geocode_counts,
        health=decision.health,
        item_count=decision.item_count,
        previous_item_count=decision.previous_item_count,
        error_message=decision.error_message,
    )


def _target_has_image_files(target: Path) -> bool:
    return target.is_dir() and any(path.is_file() for path in target.iterdir())


def _hold_zero_selection_media(
    media: _MediaRun,
    entity_index: dict[str, Path],
    alerts: list[dict],
    *,
    has_records: bool,
    source: Source,
) -> None:
    """Keep the live stock when a healthy archive plan selects zero images."""
    if isinstance(source.media, HttpImagesMediaConfig):
        return
    prepared = media.prepared
    if (
        not has_records
        or media.status != MEDIA_UPDATED
        or prepared is None
        or prepared.stats.selected != 0
        or not _target_has_image_files(prepared.target_dir)
    ):
        return
    media.preserved_bilder = _existing_bilder(entity_index)
    media.preserve_stock = True
    media.hold()
    alerts.append(
        alert(
            "media_preserved",
            "alert",
            message=(
                "zero images selected: kept the existing image stock because "
                "the archive plan matched no files"
            ),
        )
    )


def _inject_preserved_bilder(
    record: dict,
    external_id: str,
    media: _MediaRun,
) -> None:
    """Feed the previous images back into the record before it is mapped.

    Preserved images take the same route as freshly staged ones, so both are
    mapped, normalized and validated identically instead of being grafted onto
    a document that validation has already passed.
    """
    if media.status != MEDIA_PRESERVED:
        return
    bilder = media.preserved_bilder.get(external_id)
    if bilder:
        record["_media"] = {"bilder": bilder}


@dataclass
class _MediaRun:
    """Best-effort media lifecycle of a single source run.

    Media never decides the primary import: a missing, corrupt or unsafe
    archive keeps the previous image stock and only adds a warning. The
    prepared plan lives in a staging directory until the source guards have
    passed, so a failing source publishes no images at all.
    """

    configured: bool
    status: str = MEDIA_NONE
    prepared: PreparedMedia | None = None
    preserved_bilder: dict[str, list] = field(default_factory=dict)
    preserve_stock: bool = False

    def discard(self) -> None:
        """Give up the prepared plan; the previous stock stays untouched."""
        self.status = MEDIA_NONE

    def hold(self) -> None:
        """Keep the previous stock instead of publishing a healthy plan."""
        self.status = MEDIA_PRESERVED

    def cleanup(self) -> None:
        if self.prepared is not None:
            self.prepared.cleanup()

    def report(self) -> dict[str, object] | None:
        if not self.configured:
            return None
        published = self.status == MEDIA_UPDATED or self.preserve_stock
        if published and self.prepared is not None:
            counters = {
                name: getattr(self.prepared.stats, name) for name in MEDIA_COUNTERS
            }
        else:
            counters = dict.fromkeys(MEDIA_COUNTERS, 0)
        return {"status": self.status, **counters}


def _idle_media(source: Source) -> dict[str, object] | None:
    return _MediaRun(configured=source.media is not None).report()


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
    """Stage ZIP, HTTP, or static images and inject them into the adapter records."""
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
        elif isinstance(source.media, StaticImageMediaConfig):
            prepared = prepare_static_images(records, source, instance_dir)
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
    except Exception as exc:  # noqa: BLE001
        for record in records:
            record.pop("_media", None)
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


def _fetch_media_with_timeout(
    media: MediaConfig,
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> bytes:
    """Bound the archive download on its own clock.

    The download runs in its own executor so a stalled archive cannot eat the
    adapter budget, and the timed-out worker is abandoned rather than joined:
    the source must finish its import even while the socket is still open.
    """
    executor = ThreadPoolExecutor(max_workers=1)
    try:
        future = executor.submit(get_payload, media.url, fixtures_dir, http)
        return future.result(timeout=MEDIA_TIMEOUT_S)
    except FuturesTimeout as exc:
        raise TimeoutError(
            f"media archive download timed out after {MEDIA_TIMEOUT_S}s"
        ) from exc
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


def _existing_bilder(index: dict[str, Path]) -> dict[str, list]:
    existing: dict[str, list] = {}
    for external_id, path in index.items():
        document = json.loads(path.read_text(encoding="utf-8"))
        bilder = document.get("bilder")
        if isinstance(bilder, list) and bilder:
            existing[external_id] = bilder
    return existing


def _drop_empty_media_dirs(instance_dir: Path) -> None:
    """Undo the scaffolding a staged plan created for a dry run."""
    for path in (instance_dir / "data" / "bilder", instance_dir / "data"):
        with suppress(OSError):
            path.rmdir()


def _publish_media(
    instance_dir: Path,
    source: Source,
    media: _MediaRun,
    observed: set[str],
    *,
    written: set[str],
    index: dict[str, Path],
    dry_run: bool,
    prunes_removed: bool,
) -> str | None:
    """Apply the media decision and report a failure instead of raising.

    Publishing is the last best-effort step of the source run, so a broken
    swap degrades into a preserved run with a warning rather than losing the
    primary import that is already transformed and waiting to be written.
    """
    if dry_run or not media.configured:
        return None
    try:
        if media.status == MEDIA_UPDATED and media.prepared is not None:
            _protect_retained_images(source, media.prepared, index, observed, written)
            media.prepared.commit()
        elif media.status == MEDIA_PRESERVED and prunes_removed:
            _prune_preserved_images(instance_dir, source, media, observed)
    except Exception as exc:  # noqa: BLE001
        if media.prepared is not None:
            _recover_media_directory(media.prepared)
        media.hold()
        return f"media publish failed: {exc}"
    return None


def _protect_retained_images(
    source: Source,
    prepared: PreparedMedia,
    index: dict[str, Path],
    observed: set[str],
    written: set[str],
) -> None:
    """Carry the images of documents this run keeps as they are into staging.

    An observed entity survives untouched when its record failed to transform
    or when the upsert skips it as manually edited. Its stored ``bilder``
    therefore outlive the swap and the bytes they point at have to outlive it
    too. The copy runs last and overwrites, which keeps the retained bytes even
    when the archive still ships the same path with different content.

    A static image is one file owned by the source config and shared by every
    record. A single retained document must not pin those bytes.
    """
    if isinstance(source.media, StaticImageMediaConfig):
        return
    for external_id in sorted(observed):
        path = index.get(external_id)
        if path is None:
            continue
        document = json.loads(path.read_text(encoding="utf-8"))
        if external_id in written and not document.get("manuell_bearbeitet"):
            continue
        for name in _local_image_names(source.id, document.get("bilder")):
            published = prepared.target_dir / name
            if published.is_file():
                shutil.copyfile(published, prepared.staging_dir / name)


def _recover_media_directory(prepared: PreparedMedia) -> None:
    """Undo a half-finished swap that left the stock in the backup sibling."""
    backup = prepared.target_dir.with_name(f".{prepared.target_dir.name}.backup")
    if not backup.exists():
        return
    if prepared.target_dir.exists():
        shutil.rmtree(backup, ignore_errors=True)
        return
    with suppress(OSError):
        os.replace(backup, prepared.target_dir)


def _drop_unpublished_bilder(
    documents: list[dict],
    index: dict[str, Path],
) -> None:
    """Take image references off documents whose images never reached disk.

    An existing entity falls back to the ``bilder`` its canonical file already
    holds, a value that passed validation when it was written. A new entity
    loses the optional field entirely, which cannot invalidate a document that
    validated with it.
    """
    for document in documents:
        path = index.get(document.get("external_id"))
        stored = None
        if path is not None:
            candidate = json.loads(path.read_text(encoding="utf-8")).get("bilder")
            if isinstance(candidate, list) and candidate:
                stored = candidate
        if stored is None:
            document.pop("bilder", None)
        else:
            document["bilder"] = stored


def _prune_preserved_images(
    instance_dir: Path,
    source: Source,
    media: _MediaRun,
    observed: set[str],
) -> None:
    """Keep exactly the preserved images of currently observed records.

    Unlike a committed plan this edits the live directory in place, so a
    preserved run leaves no staging or backup siblings behind. Without an
    observed record there is no reference set to keep against, so the empty
    case bails out here instead of trusting the caller to have excluded it.
    """
    if not observed:
        return
    target = instance_dir / "data" / "bilder" / source.id
    if not target.is_dir():
        return
    keep = {
        name
        for external_id in observed
        for name in _local_image_names(
            source.id, media.preserved_bilder.get(external_id)
        )
    }
    for path in sorted(target.iterdir()):
        if path.is_file() and path.name not in keep:
            path.unlink()


def _local_image_names(source_id: str, bilder: object) -> list[str]:
    """Filenames of the images a document holds inside its own source folder."""
    if not isinstance(bilder, list):
        return []
    prefix = f"/bilder/{source_id}/"
    names: list[str] = []
    for image in bilder:
        url = image.get("bild_url") if isinstance(image, dict) else None
        if not isinstance(url, str) or not url.startswith(prefix):
            continue
        name = url.removeprefix(prefix)
        if name and "/" not in name:
            names.append(name)
    return names


def _adapter_timeout_s(source: Source) -> float:
    if source.adapter_timeout_s is None:
        return ADAPTER_TIMEOUT_S
    return float(source.adapter_timeout_s)


def _expression_reads_follow(expr: object, keys: dict[str, str]) -> bool:
    if isinstance(expr, str):
        return expr in keys
    if not isinstance(expr, dict):
        return False
    path = expr.get("path")
    if isinstance(path, str) and path in keys:
        return True
    parts = expr.get("join")
    return isinstance(parts, list) and any(
        _expression_reads_follow(part, keys) for part in parts
    )


def _follow_mapped_fields(source: Source) -> tuple[str, ...]:
    if source.follow is None:
        return ()
    keys = source.follow.selectors
    return tuple(
        name
        for name, expr in source.mapping.items()
        if _expression_reads_follow(expr, keys)
    )


def _carried_termine(
    source: Source,
    external_id: str,
    skipped_follow: tuple[str, ...],
    existing: dict | None,
) -> dict | None:
    """Stored dates for a skipped detail page that holds part of the date.

    The date step reads raw fields, which a skipped follow leaves empty, so
    the record would lose its time or fail with "no usable dates". The
    listing fingerprint is unchanged, so the stored dates still hold.
    """
    if (
        source.follow is None
        or external_id not in skipped_follow
        or not isinstance(existing, dict)
        or not set(DATE_RAW_KEYS) & set(source.follow.selectors)
        or not (existing.get("start") or existing.get("wiederholung"))
    ):
        return None
    return {key: existing.get(key) for key in ("start", "ende", "wiederholung")}


def _carry_follow_fields(document: dict, existing: dict, source: Source) -> None:
    for name in _follow_mapped_fields(source):
        if document.get(name) is None and existing.get(name) is not None:
            document[name] = existing[name]


def _fetch_with_timeout(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None,
    follow_prior: dict[str, FollowPrior] | None = None,
    now: datetime | None = None,
) -> AdapterBatch:
    idle_limit = _adapter_timeout_s(source)
    watch = FetchWatch()

    def watched() -> AdapterBatch:
        bind_watch(watch)
        try:
            return fetch_batch(
                source,
                fixtures_dir,
                http,
                follow_prior=follow_prior,
                now=now,
            )
        finally:
            bind_watch(None)

    executor = ThreadPoolExecutor(max_workers=1)
    started = time.monotonic()
    try:
        future = executor.submit(watched)
        while True:
            clock = time.monotonic()
            cap_left = ADAPTER_CAP_S - (clock - started)
            idle_left = idle_limit - (clock - watch.last_progress)
            if cap_left <= 0:
                raise TimeoutError(
                    f"adapter {source.adapter!r} exceeded the {ADAPTER_CAP_S}s cap"
                )
            # A retry wait holds the clock: Retry-After is not silence.
            if not watch.holding and idle_left <= 0:
                raise TimeoutError(
                    f"adapter {source.adapter!r} timed out after {idle_limit}s"
                    " without new data"
                )
            step = cap_left if watch.holding else min(cap_left, idle_left)
            if watch.holding:
                step = min(step, 1.0)
            done, _ = wait([future], timeout=step)
            if done:
                return future.result()
    finally:
        # stops an abandoned worker before its next request
        watch.cancel()
        executor.shutdown(wait=False, cancel_futures=True)


def _issue_alert(issue: RecordIssue) -> dict:
    return alert(
        issue.kind,
        issue.severity,
        external_id=issue.external_id,
        fields=list(issue.fields),
        message=issue.message,
    )


def _is_geo_only_enrichment_issue(issue: RecordIssue, source: Source) -> bool:
    fields = set(issue.fields)
    return source.geo is not None and bool(fields) and fields <= {"lat", "lon"}


def _is_redundant_geo_enrichment_missing(
    issue: RecordIssue,
    source: Source,
) -> bool:
    return issue.kind == "enrichment_missing" and _is_geo_only_enrichment_issue(
        issue, source
    )


def _is_specific_geo_enrichment_issue(
    issue: RecordIssue,
    source: Source,
) -> bool:
    return issue.kind in {
        "enrichment_ambiguous",
        "enrichment_conflict",
    } and _is_geo_only_enrichment_issue(issue, source)


def _geo_required_without_resolution(
    source: Source,
    geo: dict[str, int] | None,
) -> bool:
    """Aggregate guard: a batch that resolves nothing at all is a source failure.

    Individual unresolved records stay non-fatal as long as at least one
    sibling resolved, so only a total loss of coordinates aborts the source.
    """
    if source.geo is None or not source.geo.required or geo is None:
        return False
    return geo["resolved"] == 0 and geo["unresolved"] > 0


def _finite_geo(document: dict) -> bool:
    lat = document.get("lat")
    lon = document.get("lon")
    return (
        not isinstance(lat, bool)
        and isinstance(lat, (int, float))
        and math.isfinite(lat)
        and not isinstance(lon, bool)
        and isinstance(lon, (int, float))
        and math.isfinite(lon)
    )


def _same_geocode_address(document: dict, existing: dict) -> bool:
    incoming = document.get("adresse")
    stored = existing.get("adresse")
    if not isinstance(incoming, str) or not isinstance(stored, str):
        return False
    incoming_key = normalize_address_key(incoming)
    stored_key = normalize_address_key(stored)
    return bool(incoming_key) and incoming_key == stored_key


def _keep_stored_geo(
    document: dict, existing: dict | None, lookup: GeoLookup | None
) -> None:
    if lookup is None or lookup.kind == "hit":
        return
    if not isinstance(existing, dict) or not _finite_geo(existing):
        return
    if not _same_geocode_address(document, existing):
        return
    document["lat"] = existing["lat"]
    document["lon"] = existing["lon"]
    for key in ("quartier", "kreis", "ausserhalb_perimeter"):
        if key in existing:
            document[key] = existing[key]


def _in_cluster_map(rows: list[dict], key: str) -> bool:
    return any(
        isinstance(row.get("members"), list) and key in row["members"] for row in rows
    )


def _keep_existing_member(
    members: dict[str, dict],
    existing: dict | None,
    hold_published: set[str],
    cluster_rows: list[dict],
) -> None:
    if not isinstance(existing, dict):
        return
    key = existing.get("external_id")
    if not isinstance(key, str) or not key:
        return
    if key in members:
        if not _in_cluster_map(cluster_rows, key):
            hold_published.add(key)
        return
    if existing.get("quellen"):
        return
    put_member(members, existing)


def _skip_entity_upsert(rows: list[dict], external_id: str, doc: dict) -> bool:
    for row in rows:
        members_list = row.get("members")
        if not isinstance(members_list, list) or external_id not in members_list:
            continue
        status = row.get("status")
        if status == "merged":
            return external_id != row.get("survivor_external_id")
        if status == "suppressed_manual":
            return doc.get("manuell_bearbeitet") is not True
    return False


def _entity_file_count(instance_dir: Path, source: Source) -> int:
    folder = source_dir(instance_dir, source.entitaet, source.id)
    if not folder.is_dir():
        return 0
    if source.entitaet == "organisation":
        return int((folder / f"{source.id}.json").is_file())
    return sum(1 for _ in folder.glob("*.json"))


def _parse_last_success(raw: str | None) -> datetime | None:
    if not raw:
        return None
    return datetime.fromisoformat(raw)


def _usable_external_id(record: dict, source: Source) -> str | None:
    raw_id = get_by_dotted_path(record, source.external_id_path)
    if raw_id is None:
        return None
    text = str(raw_id).strip()
    return text or None


def _organisation_doc(
    source: Source,
    instance_dir: Path,
    now_iso: str,
    *,
    geocoder: Geocoder | None = None,
    existing: dict | None = None,
) -> tuple[dict, GeoLookup | None, list[RecordIssue]]:
    org = source.organisation
    adresse = org.get("adresse")
    if not isinstance(adresse, str) or not adresse.strip():
        adresse = None
    doc: dict = {
        "id": f"og_{source.id}",
        "slug": source.id,
        "external_id": upsert_key(source.id, source.id),
        "source": source.id,
        "source_url": source.public_url or source.url,
        "first_seen": now_iso,
        "manuell_bearbeitet": False,
        "lizenz": source.lizenz,
        "name": org["name"],
        "website": org.get("website"),
    }
    if adresse is not None:
        doc["adresse"] = adresse
    lookup: GeoLookup | None = None
    issues: list[RecordIssue] = []
    if adresse is not None:
        doc, issues, lookup = apply_geocode(doc, "organisation", geocoder)
        _keep_stored_geo(doc, existing, lookup)
        quartier, kreis, ausserhalb = assign_quartier(
            doc.get("lat"),
            doc.get("lon"),
            instance_dir / "geo" / "quartiere.geojson",
        )
        if doc.get("lat") is not None or quartier is not None:
            doc["quartier"] = quartier
            doc["kreis"] = kreis
            doc["ausserhalb_perimeter"] = ausserhalb
    return doc, lookup, issues


def _upsert(
    instance_dir: Path,
    doc: dict,
    entitaet: str,
    source_id: str,
    *,
    dry_run: bool,
    index: dict[str, Path] | None = None,
) -> str:
    if dry_run:
        return _simulate_upsert(instance_dir, doc, entitaet, source_id, index=index)
    return upsert(instance_dir, doc, entitaet, source_id, index=index)


def _simulate_upsert(
    instance_dir: Path,
    doc: dict,
    entitaet: str,
    source_id: str,
    index: dict[str, Path] | None = None,
) -> str:
    if index is None:
        index = load_index(instance_dir, entitaet, source_id)
    existing_path = index.get(doc["external_id"])
    if existing_path is None:
        return "new"
    existing = json.loads(existing_path.read_text(encoding="utf-8"))
    if existing.get("manuell_bearbeitet"):
        return "skipped_manual"
    to_write = {k: v for k, v in doc.items() if k != "last_seen"}
    to_write["first_seen"] = existing["first_seen"]
    to_write["id"] = existing["id"]
    to_write["slug"] = existing["slug"]
    if dumps(to_write) == existing_path.read_text(encoding="utf-8"):
        return "unchanged"
    return "changed"


def _delete_retired_entities(
    instance_dir: Path, source: Source, *, dry_run: bool
) -> int:
    """Drop files left in another entity folder after this source changes type."""
    removed = 0
    for entitaet in FOLDER:
        if entitaet in {source.entitaet, "organisation"}:
            continue
        directory = source_dir(instance_dir, entitaet, source.id)
        if not directory.is_dir():
            continue
        files = [path for path in directory.glob("*.json") if path.is_file()]
        removed += len(files)
        if dry_run:
            continue
        for path in files:
            path.unlink()
        with suppress(OSError):
            directory.rmdir()
    return removed


def _delete_missing(
    instance_dir: Path,
    entitaet: str,
    source_id: str,
    observed_keys: set[str],
    *,
    dry_run: bool,
    index: dict[str, Path] | None = None,
) -> int:
    if index is None:
        index = load_index(instance_dir, entitaet, source_id)
    if dry_run:
        return sum(1 for key in index if key not in observed_keys)
    return len(
        delete_missing(instance_dir, entitaet, source_id, observed_keys, index=index)
    )
