from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

from selectolax.parser import HTMLParser

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.result import AdapterBatch
from chreisplus.issues import RecordIssue
from chreisplus.register.models import CrawlEnrichment, CrawlFollow, Source
from chreisplus.store.identity import upsert_key
from chreisplus.transform.mapping import get_by_dotted_path

MAX_PAGES = 50
_ATTR = re.compile(r"^(.*)::attr\(([A-Za-z0-9_-]+)\)\s*$")
_HTML = re.compile(r"^(.*)::html\s*$")


@dataclass(frozen=True)
class FollowPrior:
    fingerprint: str
    followed: bool


def listing_fingerprint(record: dict[str, Any], exclude: tuple[str, ...]) -> str:
    payload = {key: value for key, value in record.items() if key not in exclude}
    blob = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        default=str,
    )
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def follow_selectors_hash(follow: CrawlFollow) -> str:
    payload = {"exclude": list(follow.exclude), "selectors": follow.selectors}
    blob = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    return fetch_batch(source, fixtures_dir, http).records


def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: Mapping[str, FollowPrior] | None = None,
) -> AdapterBatch:
    records = _fetch_primary(source, fixtures_dir, http)
    issues: list[RecordIssue] = []
    skipped_follow: tuple[str, ...] = ()
    followed_ok: dict[str, str] = {}
    for enrichment in source.enrichments:
        issues.extend(
            _apply_enrichment(
                records,
                enrichment,
                fixtures_dir,
                http,
                source_id=source.id,
                external_id_path=source.external_id_path,
            )
        )
    if source.follow is not None:
        follow_issues, skipped_follow, followed_ok = _apply_follow(
            records,
            source.follow,
            fixtures_dir,
            http,
            source_id=source.id,
            external_id_path=source.external_id_path,
            follow_prior=follow_prior or {},
        )
        issues.extend(follow_issues)
    return AdapterBatch(
        records=records,
        issues=issues,
        skipped_follow=skipped_follow,
        followed_ok=followed_ok,
    )


def _fetch_primary(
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
        page_rows = _extract_page(
            html,
            source.item_selector,
            source.selectors,
            page_url=url,
            exclude=source.exclude,
        )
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
            source.item_selector,
            source.selectors,
            page_url=source.url,
            exclude=source.exclude,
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
            source.item_selector,
            source.selectors,
            page_url=source.url,
            exclude=source.exclude,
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
    html: bytes,
    item_selector: str,
    selectors: dict[str, str],
    *,
    page_url: str,
    exclude: tuple[str, ...] = (),
) -> list[dict[str, Any]]:
    tree = HTMLParser(html)
    rows: list[dict[str, Any]] = []
    try:
        nodes = tree.css(item_selector)
    except Exception as exc:
        raise ValueError(f"invalid item_selector {item_selector!r}") from exc
    for node in nodes:
        _apply_exclude(node, exclude)
        row: dict[str, Any] = {}
        for key, spec in selectors.items():
            row[key] = _extract_field(node, spec, page_url)
        rows.append(row)
    return rows


def _join_key(value: Any) -> str | None:
    if value is None:
        return None
    return str(value).strip() or None


def _external_id(
    record: dict[str, Any], source_id: str, external_id_path: str
) -> str | None:
    raw_external_id = get_by_dotted_path(record, external_id_path)
    if raw_external_id is None:
        return None
    text = str(raw_external_id).strip()
    return upsert_key(source_id, text) if text else None


def _apply_exclude(tree: Any, exclude: tuple[str, ...]) -> None:
    for spec in exclude:
        try:
            found = tree.css(spec)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        for node in found:
            node.decompose()


def _apply_follow(
    records: list[dict[str, Any]],
    follow: CrawlFollow,
    fixtures_dir: Path,
    http: HttpConfig | None,
    *,
    source_id: str,
    external_id_path: str,
    follow_prior: Mapping[str, FollowPrior],
) -> tuple[list[RecordIssue], tuple[str, ...], dict[str, str]]:
    probe = HTMLParser(b"<html></html>")
    _apply_exclude(probe, follow.exclude)
    for spec in follow.selectors.values():
        _extract_field(probe, spec, "")

    issues: list[RecordIssue] = []
    skipped: list[str] = []
    followed_ok: dict[str, str] = {}
    fetched = 0
    needed = 0
    selector_keys = tuple(follow.selectors)
    for record in records:
        for field in selector_keys:
            record.setdefault(field, None)
        fingerprint = listing_fingerprint(record, selector_keys)
        follow_url = _join_key(record.get(follow.url_field))
        external_id = _external_id(record, source_id, external_id_path)
        if follow_url is None:
            issues.append(
                RecordIssue(
                    kind="follow_missing",
                    severity="warn",
                    external_id=external_id,
                    fields=selector_keys,
                    message="no follow url on the primary record",
                )
            )
            continue
        prior = follow_prior.get(external_id) if external_id is not None else None
        if prior is not None and prior.followed and prior.fingerprint == fingerprint:
            skipped.append(external_id)
            continue
        needed += 1
        try:
            html = get_payload(follow_url, fixtures_dir, http)
        except (OSError, PermissionError, TimeoutError, ValueError):
            issues.append(
                RecordIssue(
                    kind="follow_failed",
                    severity="warn",
                    external_id=external_id,
                    fields=selector_keys,
                    message="follow page could not be fetched",
                )
            )
            continue
        fetched += 1
        if external_id is not None:
            followed_ok[external_id] = fingerprint
        tree = HTMLParser(html)
        _apply_exclude(tree, follow.exclude)
        extracted = {
            key: _extract_field(tree, spec, follow_url)
            for key, spec in follow.selectors.items()
        }
        conflicting: list[str] = []
        for field, value in extracted.items():
            if record.get(field) is None:
                record[field] = value
            elif value is not None and record[field] != value:
                conflicting.append(field)
        if conflicting:
            issues.append(
                RecordIssue(
                    kind="follow_conflict",
                    severity="warn",
                    external_id=external_id,
                    fields=tuple(conflicting),
                    message="follow values conflict with the primary record",
                )
            )
    if follow.required and needed > 0 and fetched == 0:
        raise ValueError("required follow fetched zero pages")
    return issues, tuple(skipped), followed_ok


def _any_match(
    records: list[dict[str, Any]],
    enrichment: CrawlEnrichment,
    index: dict[str, list[dict[str, Any]]],
) -> bool:
    return any(
        _join_key(record.get(enrichment.primary_key)) in index for record in records
    )


def _apply_enrichment(
    records: list[dict[str, Any]],
    enrichment: CrawlEnrichment,
    fixtures_dir: Path,
    http: HttpConfig | None,
    *,
    source_id: str,
    external_id_path: str,
) -> list[RecordIssue]:
    html = get_payload(enrichment.url, fixtures_dir, http)
    enrichment_rows = _extract_page(
        html,
        enrichment.item_selector,
        enrichment.selectors,
        page_url=enrichment.url,
    )
    if enrichment.required and not enrichment_rows:
        raise ValueError("required enrichment extracted zero records")

    index: dict[str, list[dict[str, Any]]] = {}
    for enrichment_row in enrichment_rows:
        key = _join_key(enrichment_row.get(enrichment.enrichment_key))
        if key is not None:
            index.setdefault(key, []).append(enrichment_row)
    if enrichment.required and not index:
        raise ValueError("required enrichment extracted zero usable join keys")
    if enrichment.required and records and not _any_match(records, enrichment, index):
        raise ValueError("required enrichment matched zero primary records")

    issues: list[RecordIssue] = []
    for record in records:
        key = _join_key(record.get(enrichment.primary_key))
        matches = index.get(key, []) if key is not None else []
        raw_external_id = get_by_dotted_path(record, external_id_path)
        external_id = None
        if raw_external_id is not None:
            text = str(raw_external_id).strip()
            if text:
                external_id = upsert_key(source_id, text)
        if not matches:
            issues.append(
                RecordIssue(
                    kind="enrichment_missing",
                    severity="warn",
                    external_id=external_id,
                    fields=enrichment.fields,
                    message="no enrichment row matched the primary record",
                )
            )
            continue
        if len(matches) > 1:
            issues.append(
                RecordIssue(
                    kind="enrichment_ambiguous",
                    severity="warn",
                    external_id=external_id,
                    fields=enrichment.fields,
                    message="multiple enrichment rows matched the primary record",
                )
            )
            continue

        match = matches[0]
        conflicting_fields: list[str] = []
        for field in enrichment.fields:
            enrichment_value = match.get(field)
            if record.get(field) is None:
                record[field] = enrichment_value
            elif enrichment_value is not None and record[field] != enrichment_value:
                conflicting_fields.append(field)
        if conflicting_fields:
            issues.append(
                RecordIssue(
                    kind="enrichment_conflict",
                    severity="warn",
                    external_id=external_id,
                    fields=tuple(conflicting_fields),
                    message="enrichment values conflict with the primary record",
                )
            )
    return issues


def _inner_html(node: Any) -> str:
    parts: list[str] = []
    child = node.child
    while child is not None:
        parts.append(child.html or "")
        child = child.next
    return "".join(parts)


def _extract_field(node: Any, spec: str, page_url: str) -> str | None:
    stripped = spec.strip()
    if "::html" in stripped and "::attr(" in stripped:
        raise ValueError(f"invalid selector {spec!r}")
    html_match = _HTML.fullmatch(stripped)
    if html_match:
        css = html_match.group(1).strip()
        if css:
            try:
                found = node.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {spec!r}") from exc
            if not found:
                return None
            target = found[0]
        else:
            target = node
        value = _inner_html(target).strip()
        return value or None
    match = _ATTR.fullmatch(stripped)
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
        if attr.lower() in {"href", "src", "data-link", "data-src"}:
            if not value:
                return None
            if value.startswith(("http://", "https://", "file:")):
                return value
            return urljoin(page_url, value)
        return value
    try:
        found = node.css(stripped)
    except Exception as exc:
        raise ValueError(f"invalid selector {spec!r}") from exc
    if not found:
        return None
    text = found[0].text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None
