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
    pagination = source.pagination or {}
    if "url_template" in pagination:
        n = int(pagination.get("start") or 1)
        url: str | None = pagination["url_template"].format(url=source.url, n=n)
    else:
        n = 0
        url = source.url
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    pages = 0
    while url is not None:
        pages += 1
        if pages > MAX_PAGES:
            raise ValueError(f"crawl pagination exceeded {MAX_PAGES} pages")
        if url in seen:
            raise ValueError(f"crawl pagination cycle at {url}")
        seen.add(url)
        html = get_payload(url, fixtures_dir, http)
        page_rows = _extract_page(html, source, page_url=url)
        if not page_rows:
            break
        rows.extend(page_rows)
        if "url_template" in pagination:
            n += 1
            url = pagination["url_template"].format(url=source.url, n=n)
        elif pagination.get("rel") == "next":
            url = _rel_next(html, url)
        else:
            url = None
        if url is not None and pages >= MAX_PAGES:
            raise ValueError(f"crawl pagination exceeded {MAX_PAGES} pages")
    return rows


def _rel_next(html: bytes, page_url: str) -> str | None:
    tree = HTMLParser(html)
    for css in ("link[rel=next]", "a[rel=next]"):
        found = tree.css(css)
        if found:
            href = found[0].attributes.get("href")
            if href:
                return urljoin(page_url, href.strip())
    return None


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
