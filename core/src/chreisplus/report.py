from __future__ import annotations

from chreisplus.store.serialize import dumps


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
    geocode: dict[str, int] | None = None,
    health: str = "ok",
    item_count: int = 0,
    previous_item_count: int | None = None,
    error_message: str | None = None,
) -> dict:
    """Build one source entry of the run report.

    ``media`` is present only for sources that configure media enrichment and
    always carries the same keys, so consumers can diff runs without special
    casing. ``status`` is ``updated`` when a fresh archive plan was published,
    ``preserved`` when the previous image stock was kept for the currently
    observed records instead — because the archive run failed, or because an
    empty batch suppressed entity deletion and a healthy plan would have
    orphaned live references — and ``none`` when this run applied no media
    change at all. A dry run reports the plan it would publish.

    The counters describe that plan: ``matched`` archive images joined to a
    current record, ``selected`` images published after the per-record limit,
    ``missing`` records without a usable join key plus unique usable keys left
    without a selected image, ``orphaned`` valid archive images without a
    current record, and ``invalid`` archive entries rejected as non-images.
    They are non-zero only when ``status`` is ``updated`` or when a
    zero-selection preserve-stock hold kept the previous stock while reporting
    the discarded plan; discarded, failed, archive-failure preserved, and
    ordinary zero-record holds report zeros.
    """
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
    if error_message is not None:
        report["error_message"] = error_message
    if geo is not None:
        report["geo"] = geo
    if media is not None:
        report["media"] = media
    if geocode is not None:
        report["geocode"] = geocode
    return report


def alert(kind: str, severity: str, **details: object) -> dict:
    return {"kind": kind, "severity": severity, **details}


def build_report(
    sources: list[dict],
    duration: float,
    dedup: dict | None = None,
) -> dict:
    report = {
        "sources": sources,
        "new": sum(s.get("new", 0) for s in sources),
        "changed": sum(s.get("changed", 0) for s in sources),
        "removed": sum(s.get("removed", 0) for s in sources),
        "errors": [e for s in sources for e in s.get("errors", [])],
        "duration": duration,
        "skipped": sum(1 for s in sources if s.get("status") == "skipped"),
        "alerts": [a for s in sources for a in s.get("alerts", [])],
        "dedup": dedup or {"clusters": 0, "merged_members": 0, "suppressed_manual": 0},
    }
    return report


def exit_code(sources: list[dict]) -> int:
    due = [s for s in sources if s.get("status") != "skipped"]
    if due and all(s.get("status") == "failed" for s in due):
        return 1
    return 0


def dumps_report(report: dict) -> str:
    return dumps(report)
