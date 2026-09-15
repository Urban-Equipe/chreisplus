from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig, post_json
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    raw = _load(source, fixtures_dir, http)
    payload = json.loads(raw)
    if not isinstance(payload, dict):
        raise TypeError("GraphQL payload must be a JSON object")
    data = payload.get("data")
    if not isinstance(data, dict):
        raise TypeError("GraphQL response data must be an object")
    if _has_next_page(data):
        raise ValueError("GraphQL connection is truncated (hasNextPage)")
    path = source.records_path or ""
    return _flatten(data, path)


def _load(source: Source, fixtures_dir: Path, http: HttpConfig | None) -> bytes:
    if source.url.startswith("file:"):
        return get_payload(source.url, fixtures_dir, http)
    if source.query is None:
        raise ValueError("graphql source requires query")
    return post_json(source.url, {"query": source.query}, http)


def _has_next_page(node: Any) -> bool:
    if isinstance(node, dict):
        page = node.get("pageInfo")
        if isinstance(page, dict) and page.get("hasNextPage") is True:
            return True
        return any(_has_next_page(value) for value in node.values())
    if isinstance(node, list):
        return any(_has_next_page(item) for item in node)
    return False


def _flatten(data: dict[str, Any], path: str) -> list[dict[str, Any]]:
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
