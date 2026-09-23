from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import read_payload
from chreisplus.adapters.flatten import flatten_records
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    raw = read_payload(source, fixtures_dir, http)
    payload = json.loads(raw)
    if source.records_path:
        return _records_from_object(payload, source.records_path)
    if not isinstance(payload, list):
        raise TypeError("REST payload must be a JSON array")
    return [item for item in payload if isinstance(item, dict)]


def _records_from_object(payload: Any, records_path: str) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        raise TypeError("REST payload must be a JSON object")
    if payload.get("error") is True:
        raise ValueError("REST payload error")
    meta = payload.get("meta")
    if isinstance(meta, dict) and meta.get("error") is True:
        raise ValueError("REST payload error")
    rows = flatten_records(payload, records_path)
    if (
        isinstance(meta, dict)
        and isinstance(meta.get("total"), int)
        and meta["total"] > len(rows)
    ):
        raise ValueError("REST payload is truncated (meta.total)")
    return rows
