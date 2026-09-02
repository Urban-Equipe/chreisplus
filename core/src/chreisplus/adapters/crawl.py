from __future__ import annotations

import json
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
    if "wordpress_ajax" in pagination:
        return _fetch_wordpress_ajax(source, fixtures_dir, http)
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


def parse_ajax_posts(html: bytes) -> tuple[str, str]:
    match = re.search(rb"\bajax_posts\s*=\s*(\{.*?\})\s*;", html, re.DOTALL)
    if match is None:
        raise ValueError("crawl wordpress_ajax ajax_posts not found")
    try:
        payload = json.loads(match.group(1))
        return str(payload["ajax_url"]), str(payload["nonce"])
    except (json.JSONDecodeError, KeyError, TypeError) as exc:
        raise ValueError("crawl wordpress_ajax invalid ajax_posts") from exc


def _fetch_wordpress_ajax(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> list[dict[str, Any]]:
    if source.url.startswith("file:") and source.url.endswith(".json"):
        payload = _ajax_payload(get_payload(source.url, fixtures_dir, http))
        rows = _extract_page(
            payload["content"].encode(),
            source,
            page_url=source.url,
        )
        num_all_pages = int(payload.get("num_all_pages") or 1)
        _require_complete(
            rows,
            payload.get("found"),
            num_all_pages=num_all_pages,
            pages_fetched=1,
        )
        return rows

    import chreisplus.adapters.http as http_mod

    listing_html = get_payload(source.url, fixtures_dir, http)
    ajax_url, nonce = parse_ajax_posts(listing_html)
    config = (source.pagination or {})["wordpress_ajax"]
    rows: list[dict[str, Any]] = []
    found: Any = None
    num_all_pages = 1
    page = 1
    while page <= num_all_pages:
        if page > MAX_PAGES:
            raise ValueError(f"crawl pagination exceeded {MAX_PAGES} pages")
        form = {
            "action": str(config["action"]),
            "nonce": nonce,
            "params[page]": str(page),
            "params[qty]": str(config.get("qty", 2000)),
            "params[type]": str(config["type"]),
            "params[source]": str(config.get("source", "default")),
            "params[people]": "0",
            "params[s]": "",
        }
        payload = _ajax_payload(http_mod.post(ajax_url, form, http))
        page_rows = _extract_page(
            payload["content"].encode(),
            source,
            page_url=source.url,
        )
        rows.extend(page_rows)
        if payload.get("found") is not None:
            found = payload["found"]
        num_all_pages = int(payload.get("num_all_pages") or 1)
        if found is not None and len(rows) >= int(found):
            break
        page += 1
    _require_complete(
        rows,
        found,
        num_all_pages=num_all_pages,
        pages_fetched=page - 1,
    )
    return rows


def _ajax_payload(body: bytes) -> dict[str, Any]:
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ValueError("crawl wordpress_ajax invalid JSON") from exc
    if not isinstance(payload, dict) or payload.get("status") != 200:
        raise ValueError("crawl wordpress_ajax status is not 200")
    if not isinstance(payload.get("content"), str):
        raise TypeError("crawl wordpress_ajax content is not a string")
    return payload


def _require_complete(
    rows: list[dict[str, Any]],
    found: Any,
    *,
    num_all_pages: int = 1,
    pages_fetched: int = 1,
) -> None:
    if found is not None:
        if len(rows) != int(found):
            raise ValueError(
                f"crawl wordpress_ajax incomplete: extracted {len(rows)} of {int(found)} rows"
            )
        return
    expected_pages = int(num_all_pages or 1)
    if expected_pages > pages_fetched:
        raise ValueError(
            f"crawl wordpress_ajax incomplete: fetched {pages_fetched} of {expected_pages} pages"
        )


def _rel_next(html: bytes, page_url: str) -> str | None:
    tree = HTMLParser(html)
    for css in ("link[rel=next]", "a[rel=next]"):
        found = tree.css(css)
        if found:
            href = found[0].attributes.get("href")
            if href:
                return urljoin(page_url, href.strip())
    return None


def _extract_page(
    html: bytes, source: Source, *, page_url: str
) -> list[dict[str, Any]]:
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
        if css:
            try:
                found = node.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {spec!r}") from exc
            if not found:
                return None
            attr_node = found[0]
        else:
            attr_node = node
        raw = attr_node.attributes.get(attr.lower()) or attr_node.attributes.get(attr)
        if raw is None:
            return None
        value = str(raw).strip()
        if attr.lower() in {"href", "src", "data-link"}:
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
