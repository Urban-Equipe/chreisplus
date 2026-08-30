from __future__ import annotations

import re
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

from selectolax.parser import HTMLParser

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

MAX_PAGES = 50
_ATTR = re.compile(r"^(.*)::attr\(([A-Za-z0-9_-]+)\)\s*$")


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    if not source.item_selector or not source.selectors:
        raise ValueError("crawl source requires item_selector and selectors")
    html = get_payload(source.url, fixtures_dir, http)
    return _extract_page(html, source, page_url=source.url)


def _extract_page(html: bytes, source: Source, *, page_url: str) -> list[dict[str, Any]]:
    tree = HTMLParser(html)
    rows: list[dict[str, Any]] = []
    try:
        nodes = tree.css(source.item_selector)
    except Exception as exc:
        raise ValueError(f"invalid item_selector {source.item_selector!r}") from exc
    for node in nodes:
        row: dict[str, Any] = {}
        for key, spec in source.selectors.items():
            row[key] = _extract_field(node, spec, page_url)
        rows.append(row)
    return rows


def _extract_field(node: Any, spec: str, page_url: str) -> str | None:
    match = _ATTR.fullmatch(spec.strip())
    if match:
        css, attr = match.group(1).strip(), match.group(2)
        if not css:
            raise ValueError(f"malformed selector {spec!r}")
        try:
            found = node.css(css)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        if not found:
            return None
        raw = found[0].attributes.get(attr.lower()) or found[0].attributes.get(attr)
        if raw is None:
            return None
        value = str(raw).strip()
        if attr.lower() in {"href", "src"}:
            return urljoin(page_url, value)
        return value
    try:
        found = node.css(spec)
    except Exception as exc:
        raise ValueError(f"invalid selector {spec!r}") from exc
    if not found:
        return None
    text = found[0].text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None
