from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from chreisplus.issues import RecordIssue


@dataclass
class AdapterBatch:
    records: list[dict[str, Any]]
    issues: list[RecordIssue] = field(default_factory=list)
    skipped_follow: tuple[str, ...] = ()
    followed_ok: dict[str, str] = field(default_factory=dict)
