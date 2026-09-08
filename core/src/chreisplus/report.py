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
    }
    if geo is not None:
        report["geo"] = geo
    return report


def alert(kind: str, severity: str, **details: object) -> dict:
    return {"kind": kind, "severity": severity, **details}


def build_report(sources: list[dict], duration: float) -> dict:
    return {
        "sources": sources,
        "new": sum(s.get("new", 0) for s in sources),
        "changed": sum(s.get("changed", 0) for s in sources),
        "removed": sum(s.get("removed", 0) for s in sources),
        "errors": [e for s in sources for e in s.get("errors", [])],
        "duration": duration,
        "skipped": sum(1 for s in sources if s.get("status") == "skipped"),
        "alerts": [a for s in sources for a in s.get("alerts", [])],
    }


def exit_code(sources: list[dict]) -> int:
    due = [s for s in sources if s.get("status") != "skipped"]
    if due and all(s.get("status") == "failed" for s in due):
        return 1
    return 0


def dumps_report(report: dict) -> str:
    return dumps(report)
