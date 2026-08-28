from __future__ import annotations

from typing import Any

from chreisplus.register.models import Source


def get_by_dotted_path(record: dict, path: str) -> Any:
    current: Any = record
    for part in path.split("."):
        if not isinstance(current, dict) or part not in current:
            return None
        current = current[part]
    return current


def map_record(raw: dict, source: Source) -> dict:
    out: dict = {}
    for field, path in source.mapping.items():
        out[field] = get_by_dotted_path(raw, path)

    if source.defaults:
        for key, value in source.defaults.items():
            if out.get(key) is None:
                out[key] = value

    out["lizenz"] = source.lizenz
    out["source"] = source.id
    return out
