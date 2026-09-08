from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class RecordIssue:
    kind: str
    severity: str
    external_id: str | None
    fields: tuple[str, ...]
    message: str
