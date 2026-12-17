from __future__ import annotations

import hashlib
import html
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

from selectolax.parser import HTMLParser

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.result import AdapterBatch
from chreisplus.adapters.skip import drop_rows
from chreisplus.issues import RecordIssue
from chreisplus.register.models import (
    CrawlEnrichment,
    CrawlFollow,
    SkipRecords,
    Source,
    SplitTermine,
)
from chreisplus.store.identity import upsert_key
from chreisplus.transform.mapping import get_by_dotted_path
from chreisplus.transform.termine import _MONTHS as _MONTH_NAMES
from chreisplus.transform.termine import (
    TerminError,
    apply_termine,
    termin_liste_daten,
)

MAX_PAGES = 50
_ATTR = re.compile(r"^(.*)::attr\(([A-Za-z0-9_-]+)\)\s*$")
_ATTRS = re.compile(r"^(.*)::attrs\(([A-Za-z0-9_-]+),(.*)\)\s*$")
_HTML = re.compile(r"^(.*)::html\s*$")
_HTML_EXCEPT = re.compile(r"^(.*?)::html-except\((.+)\)\s*$")
_FOLLOWING = re.compile(r"^(.*)::following\(([A-Za-z0-9_-]+)\)\s*$")
_PRECEDING = re.compile(r"^(.*)::preceding\(([A-Za-z0-9_-]+)\)\s*$")
_PLUS_ROOT = re.compile(r"^::plus-root\((.+)\)\s*$")
_TEXTS = re.compile(r"^(.*?)::texts\((.*)\)\s*$")
_LABELED = re.compile(r"^(.*?)::labeled\((.+)\)\s*$")
_STYLE_URL = re.compile(r"^(.*)::style-url\s*$")
_NEXT = re.compile(r"^::next(?P<html>-html)?\((?P<css>.+)\)\s*$")
_NEXT_ATTR = re.compile(r"^::next-attr\((?P<css>.+),\s*(?P<attr>[A-Za-z0-9_-]+)\)\s*$")
_CSS_URL = re.compile(r"url\(\s*(['\"]?)(?P<url>[^'\")]+)\1\s*\)")
_DATED_ITEM = re.compile(r"\d{1,2}\.")
_SUFFIX_TOKEN = re.compile(
    r"::(?:html-except\(|html(?!-)|attr\(|attrs\(|following\(|preceding\(|plus-root\("
    r"|texts\(|labeled\(|style-url|next\(|next-html\(|next-attr\()"
)
_STATED_YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
_LINE_BREAK = re.compile(r"<br\s*/?>|</(?:p|div|li|h[1-6])\s*>", flags=re.IGNORECASE)

_ZURICH = ZoneInfo("Europe/Zurich")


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


def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: Mapping[str, FollowPrior] | None = None,
) -> AdapterBatch:
    records = _fetch_primary(source, fixtures_dir, http)
    if source.fill_down:
        records = fill_down(records, source.fill_down)
    if source.skip_records:
        records = skip_records(records, source.skip_records)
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
        follow_issues, skipped_follow, followed_ok = apply_follow(
            records,
            source.follow,
            fixtures_dir,
            http,
            source_id=source.id,
            external_id_path=source.external_id_path,
            follow_prior=follow_prior or {},
        )
        issues.extend(follow_issues)
    if source.split_termine is not None:
        failed = [issue for issue in issues if issue.kind == "follow_failed"]
        if failed:
            # A record whose detail page failed has no date list, so its
            # dates would be missing and the run would delete the stored ones.
            raise ValueError(
                f"crawl split_termine: {len(failed)} detail page(s) could not be "
                "fetched; keeping the stored dates"
            )
        records = split_termine(records, source.split_termine)
    return AdapterBatch(
        records=records,
        issues=issues,
        skipped_follow=skipped_follow,
        followed_ok=followed_ok,
    )


def fill_down(
    records: list[dict[str, Any]], fields: tuple[str, ...]
) -> list[dict[str, Any]]:
    """Give a record with an empty ``fields`` value the one of the record above.

    A table names the date only on the first row of a day.
    """
    last: dict[str, Any] = {}
    out: list[dict[str, Any]] = []
    for record in records:
        copy = dict(record)
        for name in fields:
            value = copy.get(name)
            if isinstance(value, str) and value.strip():
                last[name] = value
            elif name in last:
                copy[name] = last[name]
        out.append(copy)
    return out


def skip_records(
    records: list[dict[str, Any]], skip: SkipRecords | tuple[SkipRecords, ...]
) -> list[dict[str, Any]]:
    """Leave out the records that match a skip rule."""
    skips = (skip,) if isinstance(skip, SkipRecords) else skip
    return drop_rows(records, skips, lambda record, field: record.get(field))


def split_termine(
    records: list[dict[str, Any]],
    split: SplitTermine,
    *,
    today: date | None = None,
) -> list[dict[str, Any]]:
    """One record per date of each record's written date list.

    With ``split.chronological`` the records are a listing in date order whose
    dates carry no year: each date is read as the first occurrence on or after
    the date above it, and the first one after ``today`` minus half a year, so
    a day that has just passed keeps its year instead of rolling to the next.
    """
    out: list[dict[str, Any]] = []
    now = today or datetime.now(_ZURICH).date()
    reference = now - timedelta(days=183)
    for record in records:
        key: str | None = None
        if split.key:
            names = (split.key,) if isinstance(split.key, str) else split.key
            parts = [_join_key(record.get(name)) for name in names]
            if parts[0] is None:
                continue
            key = "|".join(part or "" for part in parts)
        entries = _termin_entries(
            record.get(split.liste),
            split,
            today=reference if split.chronological else now,
        )
        if split.chronological and entries:
            reference = entries[-1][0]
        for day, text, following in entries:
            copy = {
                name: value for name, value in record.items() if name != split.liste
            }
            copy["karte_datum"] = text or day.strftime("%d.%m.%Y")
            if split.lines:
                copy["folgezeile"] = following
            if key is None:
                copy["termin_id"] = f"{day.isoformat()}|{text or ''}|{following or ''}"
            else:
                copy["termin_id"] = f"{key}|{day.isoformat()}"
            out.append(copy)
    return out


def _termin_entries(
    value: Any, split: SplitTermine, *, today: date | None = None
) -> list[tuple[Any, str | None, str | None]]:
    """(day, own text, line after it) per date.

    The text and the following line are only set when read line by line. A year
    on the line itself (before or after the day) is that line's year; a line
    that is only a heading with a year ("Konzert 2027") holds for the dates
    after it, and is put into their text.
    """
    if not split.lines:
        return [(day, None, None) for day in termin_liste_daten(value, today=today)]
    skip = re.compile(split.skip_lines) if split.skip_lines else None
    text = re.sub(r"(?i)<br\s*/?>|</(?:div|p|li|h\d)>", "\n", str(value or ""))
    text = html.unescape(re.sub(r"<[^>]+>", " ", text)).replace("\xa0", " ")
    rows = [" ".join(row.split()) for row in text.splitlines()]
    rows = [row for row in rows if row]
    entries: list[tuple[Any, str | None, str | None]] = []
    known: set[Any] = set()
    heading_year: str | None = None
    for index, line in enumerate(rows):
        following = rows[index + 1] if index + 1 < len(rows) else None
        own = _YEAR.search(line)
        year = own.group(1) if own else heading_year
        days = termin_liste_daten(f"{year} {line}" if year else line)
        if not days:
            if own:
                heading_year = own.group(1)
            continue
        if skip is not None and skip.search(f"{line} {following or ''}"):
            continue
        identity = (days[0], line, following)
        if identity in known:
            continue
        known.add(identity)
        shown = line if own or not year else _insert_year(line, year)
        entries.append((days[0], shown, following))
    return entries


_YEAR = re.compile(r"(?<!\d)((?:19|20)\d{2})(?!\d)")
_DAY_MONTH = re.compile(
    r"(\d{1,2}\.\s*)([A-Za-z\u00c4\u00d6\u00dc\u00e4\u00f6\u00fc]+)"
)


def _insert_year(line: str, year: str) -> str:
    """\"Sonntag 17. Januar, 16:30\" becomes \"Sonntag 17. Januar 2027, 16:30\"."""
    for match in _DAY_MONTH.finditer(line):
        if match.group(2).lower() in _MONTH_NAMES:
            return f"{line[: match.end()]} {year}{line[match.end() :]}"
    return line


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
        n = int(pagination.get("start", 1))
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
        if pagination.get("json_content"):
            html = _json_content(html, pagination["json_content"], url)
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


def _json_content(body: bytes, key: str, url: str) -> bytes:
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise ValueError(f"crawl page {url} is not JSON") from exc
    if not isinstance(payload, dict):
        raise TypeError(f"crawl page {url} is not a JSON object")
    content = payload.get(key)
    if content is None:
        return b""
    if not isinstance(content, str):
        raise TypeError(f"crawl page {url}: {key} is not a string")
    return content.encode()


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


_LATIN1_CHARSET = re.compile(
    rb"(charset\s*=\s*[\"']?)(?:iso-8859-1|latin-1|windows-1252)",
    re.IGNORECASE,
)
_UTF8_MARKERS = (
    b"\xc3\xa4",
    b"\xc3\xb6",
    b"\xc3\xbc",
    b"\xc3\x9f",
    b"\xe2\x80\x93",
    b"\xc2\xab",
)


def decode_html(raw: bytes) -> bytes:
    """Keep a UTF-8 body when the page declares Latin-1.

    selectolax trusts that declaration and reads the bytes as Windows-1252.
    One illegal byte is enough to fail a strict UTF-8 decode, so a body that
    already contains UTF-8 German letters or dashes is decoded with that byte
    replaced.
    """
    if _LATIN1_CHARSET.search(raw) is None:
        return raw
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError:
        if not any(marker in raw for marker in _UTF8_MARKERS):
            return raw
    rewritten = _LATIN1_CHARSET.sub(rb"\1utf-8", raw, count=1)
    return rewritten.decode("utf-8", errors="replace").encode("utf-8")


def _document_base(tree: Any, page_url: str) -> str:
    """The URL relative links on the page resolve against.

    A ``<base href>`` (ClubDesk sets ``/clubdesk/``) moves it away from the
    page's own URL, as it does in a browser.
    """
    base = tree.css_first("base[href]")
    href = base.attributes.get("href") if base is not None else None
    if not href or not href.strip():
        return page_url
    return urljoin(page_url, href.strip())


def _rel_next(html: bytes, page_url: str) -> str | None:
    tree = HTMLParser(decode_html(html))
    page_url = _document_base(tree, page_url)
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
    tree = HTMLParser(decode_html(html))
    page_url = _document_base(tree, page_url)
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


def apply_follow(
    records: list[dict[str, Any]],
    follow: CrawlFollow,
    fixtures_dir: Path,
    http: HttpConfig | None,
    *,
    source_id: str,
    external_id_path: str,
    follow_prior: Mapping[str, FollowPrior],
    base_url: str | None = None,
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
        if follow_url is not None and follow_url.startswith("/") and base_url:
            # a JSON listing carries site-relative links; crawled links are
            # already absolute
            follow_url = urljoin(base_url, follow_url)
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
        tree = HTMLParser(decode_html(html))
        _apply_exclude(tree, follow.exclude)
        base_url = _document_base(tree, follow_url)
        extracted = {
            key: _extract_field(tree, spec, base_url)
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


def _day_key(value: Any) -> tuple[int, int, int | None] | None:
    """Month, day and stated year (or None) of the first date ``value`` names."""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        start = apply_termine(
            termine_html=None, nextdate2=None, nextdate=None, karte_datum=value
        ).start
    except TerminError:
        return None
    if not start:
        return None
    year, month, day = (int(part) for part in start[:10].split("-"))
    return month, day, year if _STATED_YEAR.search(value) else None


def _enrichment_matches(
    record: dict[str, Any],
    enrichment: CrawlEnrichment,
    index: dict[Any, list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    if enrichment.join_by != "datum":
        key = _join_key(record.get(enrichment.primary_key))
        return index.get(key, []) if key is not None else []
    day = _day_key(record.get(enrichment.primary_key))
    if day is None:
        return []
    month, number, year = day
    return [
        row
        for row_year, row in index.get((month, number), [])
        if year is None or row_year is None or row_year == year
    ]


def _any_match(
    records: list[dict[str, Any]],
    enrichment: CrawlEnrichment,
    index: dict[Any, list[Any]],
) -> bool:
    return any(_enrichment_matches(record, enrichment, index) for record in records)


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

    index: dict[Any, list[Any]] = {}
    for enrichment_row in enrichment_rows:
        raw_key = enrichment_row.get(enrichment.enrichment_key)
        if enrichment.join_by == "datum":
            day = _day_key(raw_key)
            if day is not None:
                index.setdefault(day[:2], []).append((day[2], enrichment_row))
            continue
        key = _join_key(raw_key)
        if key is not None:
            index.setdefault(key, []).append(enrichment_row)
    if enrichment.required and not index:
        raise ValueError("required enrichment extracted zero usable join keys")
    if enrichment.required and records and not _any_match(records, enrichment, index):
        raise ValueError("required enrichment matched zero primary records")

    shared_days: set[tuple[int, int]] = set()
    if enrichment.join_by == "datum":
        seen: set[tuple[int, int]] = set()
        for record in records:
            day = _day_key(record.get(enrichment.primary_key))
            if day is not None:
                (shared_days if day[:2] in seen else seen).add(day[:2])

    issues: list[RecordIssue] = []
    for record in records:
        matches = _enrichment_matches(record, enrichment, index)
        # Two listing entries on one day: the date alone can't tell which of
        # them a dated paragraph belongs to.
        day = _day_key(record.get(enrichment.primary_key)) if shared_days else None
        shares_day = day is not None and day[:2] in shared_days
        raw_external_id = get_by_dotted_path(record, external_id_path)
        external_id = None
        if raw_external_id is not None:
            text = str(raw_external_id).strip()
            if text:
                external_id = upsert_key(source_id, text)
        if enrichment.join_by == "datum" and (not matches or shares_day):
            # A dated page details some agenda entries, not all of them, so
            # an entry it leaves out or can't tell apart is expected.
            continue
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


def _attr_value(node: Any, attr: str, page_url: str) -> str | None:
    raw = node.attributes.get(attr.lower()) or node.attributes.get(attr)
    if raw is None:
        return None
    value = str(raw).strip()
    if attr.lower() in {"href", "src", "data-link", "data-src"}:
        if not value:
            return None
        if value.startswith(("http://", "https://", "file:")):
            return value
        return urljoin(page_url, value)
    return value or None


def _plus_root_text(node: Any, css: str) -> str | None:
    if not css:
        raise ValueError("invalid selector '::plus-root'")
    own = re.sub(r"\s+", " ", node.text(deep=True) or "").strip()
    root = node
    while root.parent is not None:
        root = root.parent
    try:
        found = root.css(css)
    except Exception as exc:
        raise ValueError(f"invalid selector {css!r}") from exc
    extra = (found[0].text(strip=True) if found else "") or ""
    value = f"{own} {extra}".strip()
    return value or None


def _following_node(node: Any, css: str) -> Any | None:
    if not css:
        raise ValueError("invalid selector '::following'")
    origin = node.tag
    sibling = node.next
    while sibling is not None:
        tag = sibling.tag
        if tag == origin and _DATED_ITEM.search(sibling.text(strip=True) or ""):
            return None
        if tag and tag != "-text":
            if tag == css:
                return sibling
            try:
                found = sibling.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {css!r}") from exc
            if found:
                return found[0]
        sibling = sibling.next
    return None


def _preceding_node(node: Any, css: str) -> Any | None:
    if not css:
        raise ValueError("invalid selector '::preceding'")
    origin = node.tag
    sibling = node.prev
    while sibling is not None:
        tag = sibling.tag
        if tag == origin and _DATED_ITEM.search(sibling.text(strip=True) or ""):
            return None
        if tag and tag != "-text":
            if tag == css:
                return sibling
            try:
                found = sibling.css(css)
            except Exception as exc:
                raise ValueError(f"invalid selector {css!r}") from exc
            if found:
                return found[0]
        sibling = sibling.prev
    return None


def _inner_html(node: Any) -> str:
    parts: list[str] = []
    child = node.child
    while child is not None:
        parts.append(child.html or "")
        child = child.next
    return "".join(parts)


def _joined_texts(node: Any, css: str, sep: str) -> str | None:
    if not css:
        raise ValueError("invalid selector '::texts'")
    try:
        found = node.css(css)
    except Exception as exc:
        raise ValueError(f"invalid selector {css!r}") from exc
    parts: list[str] = []
    for item in found:
        text = re.sub(r"\s+", " ", item.text(deep=True) or "").strip()
        if text:
            parts.append(text)
    return sep.join(parts) or None


def _labeled_text(node: Any, css: str, label: str) -> str | None:
    """Text after ``label`` in the first ``css`` match that starts with it.

    Detail pages often list optional facts as ``<strong>Zeit:</strong> 14:00``
    lines in a fixed order with gaps, so position alone picks the wrong line.
    """
    if not css or not label.strip():
        raise ValueError("invalid selector '::labeled'")
    try:
        found = node.css(css)
    except Exception as exc:
        raise ValueError(f"invalid selector {css!r}") from exc
    # "Zeit|Datum/Zeit": any one of several labels;
    # "Kursort:>>Kursnummer:": cut the value where the stop text starts
    labels, _sep, stop = label.partition(">>")
    stop = stop.strip()
    wanted_labels = [part.strip() for part in labels.split("|") if part.strip()]
    for item in found:
        text = re.sub(r"\s+", " ", item.text(deep=True) or "").strip()
        for wanted in wanted_labels:
            if text.casefold().startswith(wanted.casefold()):
                rest = text[len(wanted) :].strip()
                if stop and stop.casefold() in rest.casefold():
                    rest = rest[: rest.casefold().index(stop.casefold())].strip()
                if rest:
                    return rest
                return _sibling_value(item)
    return None


def _sibling_value(label: Any) -> str | None:
    """Value of a label element that holds nothing but the label.

    Fact lists such as ``<label>Adresse:</label><div>Weg 9<br>8046 Zürich</div>``
    or ``<strong>Adresse</strong><span>Weg 9</span><span>8046 Zürich</span>``
    keep the value in the following sibling elements. The value is the run of
    siblings sharing the first one's tag and class, so the next label or an
    unrelated block ends it, and each line break inside becomes ", " to keep
    address lines apart.
    """
    sibling = label.next
    kind: tuple[str, str] | None = None
    parts: list[str] = []
    while sibling is not None:
        if sibling.tag and not sibling.tag.startswith(("-", "_")):
            this = (sibling.tag, str(sibling.attributes.get("class") or ""))
            if kind is None:
                kind = this
            elif this != kind:
                break
            text = _line_text(sibling)
            if text:
                parts.append(text)
        sibling = sibling.next
    return ", ".join(parts) or None


def _line_text(node: Any) -> str | None:
    marked = _LINE_BREAK.sub("\n", node.html or "")
    text = HTMLParser(marked).text(deep=True) or ""
    lines = (re.sub(r"\s+", " ", line).strip() for line in text.splitlines())
    return ", ".join(line for line in lines if line) or None


def _inner_html_except(node: Any, css: str) -> str | None:
    """Inner HTML of ``node`` without the elements matching ``css``.

    The page tree is left intact, so other fields can still read the dropped
    parts; ``css`` matches inside the element's content only.
    """
    if not css:
        raise ValueError("invalid selector '::html-except'")
    fragment = HTMLParser(_inner_html(node))
    body = fragment.body
    if body is None:
        return None
    try:
        found = body.css(css)
    except Exception as exc:
        raise ValueError(f"invalid selector {css!r}") from exc
    for item in found:
        item.decompose()
    return _inner_html(body).strip() or None


def _style_url(node: Any, page_url: str) -> str | None:
    """First ``url(...)`` in a style attribute, such as a CSS hero image."""
    style = node.attributes.get("style")
    if not style:
        return None
    match = _CSS_URL.search(str(style))
    if match is None:
        return None
    value = match.group("url").strip()
    if not value or value.lower().startswith(("data:", "javascript:")):
        return None
    if value.startswith(("http://", "https://", "file:")):
        return value
    return urljoin(page_url, value)


def _next_found(node: Any, css: str) -> Any | None:
    sibling = node.next
    while sibling is not None and (
        not sibling.tag or sibling.tag.startswith(("-", "_"))
    ):
        sibling = sibling.next
    if sibling is None:
        return None
    try:
        found = sibling.css(css)
    except Exception as exc:
        raise ValueError(f"invalid selector {css!r}") from exc
    return found[0] if found else None


def _next_field(node: Any, css: str, as_html: bool) -> str | None:
    """``css`` inside the element right after the item.

    Page builders often put an event's heading in one row and its text in the
    next, so the text belongs to the item before it. Only the next element
    sibling is read; nothing further.
    """
    found = _next_found(node, css)
    if found is None:
        return None
    if as_html:
        return _inner_html(found).strip() or None
    text = found.text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None


def _extract_field(node: Any, spec: str, page_url: str) -> str | None:
    stripped = spec.strip()
    if len(_SUFFIX_TOKEN.findall(stripped)) > 1:
        raise ValueError(f"invalid selector {spec!r}")
    next_attr = _NEXT_ATTR.fullmatch(stripped)
    if next_attr:
        found = _next_found(node, next_attr.group("css").strip())
        if found is None:
            return None
        return _attr_value(found, next_attr.group("attr"), page_url)
    following_row = _NEXT.fullmatch(stripped)
    if following_row:
        return _next_field(
            node, following_row.group("css").strip(), bool(following_row.group("html"))
        )
    html_except = _HTML_EXCEPT.fullmatch(stripped)
    if html_except:
        css = html_except.group(1).strip()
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
        return _inner_html_except(target, html_except.group(2).strip())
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
    plus_root = _PLUS_ROOT.fullmatch(stripped)
    if plus_root:
        return _plus_root_text(node, plus_root.group(1).strip())
    labeled = _LABELED.fullmatch(stripped)
    if labeled:
        return _labeled_text(node, labeled.group(1).strip(), labeled.group(2))
    style_url = _STYLE_URL.fullmatch(stripped)
    if style_url:
        css = style_url.group(1).strip()
        if not css:
            return _style_url(node, page_url)
        try:
            found = node.css(css)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        return _style_url(found[0], page_url) if found else None
    texts = _TEXTS.fullmatch(stripped)
    if texts:
        return _joined_texts(node, texts.group(1).strip(), texts.group(2))
    following = _FOLLOWING.fullmatch(stripped)
    if following:
        css, attr = following.group(1).strip(), following.group(2)
        found = _following_node(node, css)
        if found is None:
            return None
        return _attr_value(found, attr, page_url)
    preceding = _PRECEDING.fullmatch(stripped)
    if preceding:
        css, attr = preceding.group(1).strip(), preceding.group(2)
        found = _preceding_node(node, css)
        if found is None:
            return None
        return _attr_value(found, attr, page_url)
    many = _ATTRS.fullmatch(stripped)
    if many:
        css, attr, sep = many.group(1).strip(), many.group(2), many.group(3)
        if not css:
            raise ValueError(f"invalid selector {spec!r}")
        try:
            found = node.css(css)
        except Exception as exc:
            raise ValueError(f"invalid selector {spec!r}") from exc
        values = [_attr_value(item, attr, page_url) for item in found]
        return sep.join(value for value in values if value) or None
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
        return _attr_value(attr_node, attr, page_url)
    try:
        found = node.css(stripped)
    except Exception as exc:
        raise ValueError(f"invalid selector {spec!r}") from exc
    if not found:
        return None
    text = found[0].text(deep=True) or ""
    return re.sub(r"\s+", " ", text).strip() or None
