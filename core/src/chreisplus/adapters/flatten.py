from __future__ import annotations

from typing import Any


def flatten_records(data: dict[str, Any], path: str) -> list[dict[str, Any]]:
    current: list[Any] = [data]
    for part in path.split("."):
        nxt: list[Any] = []
        for node in current:
            if not isinstance(node, dict) or part not in node:
                continue
            value = node[part]
            if value is None:
                continue
            if isinstance(value, list):
                nxt.extend(item for item in value if item is not None)
            else:
                nxt.append(value)
        current = nxt
    return [item for item in current if isinstance(item, dict)]
