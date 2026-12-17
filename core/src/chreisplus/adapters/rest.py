from __future__ import annotations

import calendar
import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urljoin, urlparse
from zoneinfo import ZoneInfo

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.flatten import flatten_records
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.skip import drop_rows
from chreisplus.register.models import SkipRecords, Source
from chreisplus.transform.mapping import get_by_dotted_path

_ZURICH = ZoneInfo("Europe/Zurich")


def _add_months(day: date, months: int) -> date:
    month_index = day.month - 1 + months
    year = day.year + month_index // 12
    month = month_index % 12 + 1
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(day.day, last))


def _zeitraum_params(zeitraum: dict, now: datetime | None) -> dict[str, str]:
    if zeitraum.get("von") != "heute" or zeitraum.get("bis") != "P3M":
        raise ValueError("REST zeitraum supports only von=heute and bis=P3M")
    instant = now if now is not None else datetime.now(_ZURICH)
    if instant.tzinfo is None:
        instant = instant.replace(tzinfo=_ZURICH)
    else:
        instant = instant.astimezone(_ZURICH)
    start = instant.date()
    end = _add_months(start, 3)
    fmt = str(zeitraum["format"])
    return {
        str(zeitraum["param_von"]): start.strftime(fmt),
        str(zeitraum["param_bis"]): end.strftime(fmt),
    }


def _query_map(source: Source, now: datetime | None) -> dict[str, str]:
    query = dict(source.params or {})
    if source.zeitraum is not None:
        query.update(_zeitraum_params(source.zeitraum, now))
    return query


def _parse_json(source: Source, body: bytes) -> Any:
    """Parse the response; with json_script_id the JSON sits in that script tag of an HTML page."""
    if not source.json_script_id:
        return json.loads(body)
    match = re.search(
        r"<script\b[^>]*\bid=[\"']"
        + re.escape(source.json_script_id)
        + r"[\"'][^>]*>(.*?)</script>",
        body.decode("utf-8", errors="replace"),
        re.DOTALL,
    )
    if match is None:
        raise ValueError(f"REST page has no script element #{source.json_script_id}")
    return json.loads(match.group(1))


def _load_url(
    source: Source,
    query: dict[str, str],
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> bytes:
    if source.url.startswith("file:"):
        return get_payload(source.url, fixtures_dir, http)
    if query:
        return get_payload(f"{source.url}?{urlencode(query)}", fixtures_dir, http)
    return get_payload(source.url, fixtures_dir, http)


def _inject(row: dict[str, Any], inject: dict[str, str]) -> dict[str, Any]:
    out = dict(row)
    for key, value in inject.items():
        existing = out.get(key)
        if isinstance(existing, str) and existing.strip():
            continue
        out[key] = value
    return out


def _collect_tags(
    tags: dict[str, dict[str, list[str]]], key: str, inject: dict[str, str]
) -> None:
    fields = tags.setdefault(key, {})
    for field, value in inject.items():
        values = fields.setdefault(field, [])
        if value not in values:
            values.append(value)


def _absolute(value: str, public_url: str | None) -> str:
    if value.startswith(("http://", "https://", "file:")):
        return value
    if not public_url:
        raise ValueError("REST merge needs public_url to resolve relative URLs")
    return urljoin(public_url, value)


def _strip_prefix(value: str, prefix: str) -> str | None:
    text = value.lstrip()
    if text.startswith(prefix):
        text = text[len(prefix) :].strip()
    else:
        text = value.strip()
    return text or None


def _unique_by_path(rows: list[dict[str, Any]], path: str) -> list[dict[str, Any]]:
    """Keep the first row per non-empty identity; rows without an id stay."""
    seen: dict[str, dict[str, Any]] = {}
    leftover: list[dict[str, Any]] = []
    for row in rows:
        raw = get_by_dotted_path(row, path)
        if raw is None or not str(raw).strip():
            leftover.append(row)
            continue
        seen.setdefault(str(raw).strip(), row)
    return leftover + list(seen.values())


def _key_part(row: dict[str, Any], part: str | list[str]) -> str:
    for path in [part] if isinstance(part, str) else part:
        text = " ".join(str(get_by_dotted_path(row, path) or "").split())
        if text:
            return text
    return ""


def _group_key(row: dict[str, Any], merge: dict) -> str | None:
    paths = merge["key"]
    if isinstance(paths, list):
        # several fields together identify one series; a part may itself be a
        # list of paths (the first filled one counts); the first part must be
        # present, a missing later one counts as empty
        parts = [_key_part(row, part) for part in paths]
        if not parts[0]:
            return None
        alone = merge.get("alone")
        if alone and not any(_key_part(row, path) for path in alone["without"]):
            # nothing says where it is: this row is its own series
            return "|".join(parts) + "|#" + _key_part(row, alone["id"])
        return "|".join(parts)
    raw_key = get_by_dotted_path(row, paths)
    if raw_key is None or not str(raw_key).strip():
        return None
    key = str(raw_key).strip()
    if merge.get("strip_query"):
        key = urlparse(key).path
    return key or None


def _merge_rows(
    rows: list[dict[str, Any]],
    merge: dict,
    public_url: str | None,
) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        key = _group_key(row, merge)
        if not key:
            continue
        groups.setdefault(key, []).append(row)

    occ_cfg = merge["occurrences"]
    merged: list[dict[str, Any]] = []
    for path, group in groups.items():

        def start_of(item: dict[str, Any]) -> str:
            value = get_by_dotted_path(item, occ_cfg["start"])
            return "" if value is None else str(value)

        ordered = sorted(group, key=start_of)
        dated_in_order: list[tuple[str, dict[str, Any]]] = []
        for row in group:
            start = get_by_dotted_path(row, occ_cfg["start"])
            if start is not None and str(start).strip():
                dated_in_order.append((str(start), row))
        if dated_in_order:
            dated_in_order.sort(key=lambda item: item[0])
            base = dict(dated_in_order[0][1])
        else:
            base = dict(ordered[0])
        occurrences: list[dict[str, Any]] = []
        seen: set[tuple[str, str | None]] = set()
        for row in ordered:
            start = get_by_dotted_path(row, occ_cfg["start"])
            if start is None or not str(start).strip():
                continue
            ende_raw = get_by_dotted_path(row, occ_cfg["ende"])
            ende = None if ende_raw is None or ende_raw == "" else str(ende_raw)
            pair = (str(start), ende)
            if pair in seen:
                continue
            seen.add(pair)
            occurrences.append({"start": pair[0], "ende": pair[1]})
        occurrences.sort(key=lambda item: item["start"])
        rubrik: list[str] = []
        for row in group:
            label = row.get("rubrik")
            labels = [label] if isinstance(label, str) else label or []
            for item in labels:
                if isinstance(item, str) and item.strip() and item not in rubrik:
                    rubrik.append(item)
        if rubrik:
            base["rubrik"] = rubrik
        else:
            base.pop("rubrik", None)
        base["occurrences"] = occurrences
        base["path"] = path
        for field in ("href", "image"):
            value = base.get(field)
            if isinstance(value, str) and value:
                base[field] = _absolute(value, public_url)
        for field, prefix in (merge.get("strip_prefixes") or {}).items():
            value = base.get(field)
            if not isinstance(value, str):
                continue
            stripped = _strip_prefix(value, prefix)
            if stripped is None:
                base.pop(field, None)
            else:
                base[field] = stripped
        merged.append(base)
    return merged


def _fetch_records_payload(
    source: Source,
    query: dict[str, str],
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> list[dict[str, Any]]:
    records_path = source.records_path
    if not records_path:
        raise ValueError("REST paging requires records_path")
    if source.next_link:
        return _follow_next_links(source, query, fixtures_dir, http)
    if source.url.startswith("file:"):
        payload = _parse_json(source, _load_url(source, query, fixtures_dir, http))
        return _records_from_object(payload, records_path)
    if source.page_param:
        return _fetch_numbered_pages(source, query, fixtures_dir, http)
    rows: list[dict[str, Any]] = []
    offset = 0
    total: int | None = None
    limit = int(query.get("limit", "1000"))
    while True:
        page_query = dict(query)
        if offset:
            page_query["offset"] = str(offset)
        payload = _parse_json(source, _load_url(source, page_query, fixtures_dir, http))
        chunk, page_total = _records_page(payload, records_path)
        if total is None and page_total is not None:
            total = page_total
        rows.extend(chunk)
        if total is not None and len(rows) >= total:
            break
        if not chunk or len(chunk) < limit:
            break
        offset = len(rows)
    if total is not None and total > len(rows):
        raise ValueError("REST payload is truncated (meta.total)")
    return rows


_MAX_PAGES = 200


def _fetch_numbered_pages(
    source: Source,
    query: dict[str, str],
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> list[dict[str, Any]]:
    """Read ``page=1, 2, ...`` until the payload says the list is finished.

    A ``next`` link is the usual stop. The Events Calendar has no ``next``;
    it reports ``total_pages`` or ``total`` at the top of the JSON instead.
    """
    rows: list[dict[str, Any]] = []
    for number in range(1, _MAX_PAGES + 1):
        page_query = {**query, str(source.page_param): str(number)}
        payload = json.loads(_load_url(source, page_query, fixtures_dir, http))
        chunk, _ = _records_page(payload, str(source.records_path))
        rows.extend(chunk)
        if not isinstance(payload, dict) or payload.get("next"):
            if not isinstance(payload, dict):
                return rows
            continue
        total_pages = payload.get("total_pages")
        if isinstance(total_pages, int) and number < total_pages:
            continue
        total = payload.get("total")
        if (
            not isinstance(total_pages, int)
            and isinstance(total, int)
            and chunk
            and len(rows) < total
        ):
            continue
        return rows
    raise ValueError("REST paging did not end")


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    variants = source.variants or ({"params": {}, "inject": {}},)
    shared = _query_map(source, now)
    rows: list[dict[str, Any]] = []
    drop_keys: set[str] = set()
    exempt_keys: set[str] = set()
    # values an exempt variant injects ("zielgruppe: Kinder" for the events
    # its filter finds), per merged record, added after the merge
    tags: dict[str, dict[str, list[str]]] = {}
    for variant in variants:
        query = dict(shared)
        query.update(variant.get("params") or {})
        if source.records_path:
            chunk = _fetch_records_payload(source, query, fixtures_dir, http)
        else:
            payload = _parse_json(source, _load_url(source, query, fixtures_dir, http))
            if not isinstance(payload, list):
                raise TypeError("REST payload must be a JSON array")
            chunk = [item for item in payload if isinstance(item, dict)]
        if variant.get("drop") or variant.get("exempt"):
            if source.merge is None:
                raise ValueError("REST drop or exempt variant requires merge")
            target = exempt_keys if variant.get("exempt") else drop_keys
            for item in chunk:
                key = _group_key(item, source.merge)
                if key:
                    target.add(key)
                    if variant.get("exempt"):
                        _collect_tags(tags, key, variant.get("inject") or {})
            continue
        inject = variant.get("inject") or {}
        rows.extend(_inject(item, inject) for item in chunk)
    if source.skip_records:
        skips = source.skip_records
        if isinstance(skips, SkipRecords):
            skips = (skips,)
        rows = drop_rows(rows, skips, get_by_dotted_path)
    if source.merge is None:
        return _unique_by_path(rows, source.external_id_path)
    merged = _merge_rows(rows, source.merge, source.public_url)
    for row in merged:
        for field, values in tags.get(row.get("path") or "", {}).items():
            row[field] = values
    dropped = drop_keys - exempt_keys
    if not dropped:
        return merged
    return [row for row in merged if row.get("path") not in dropped]


MAX_LINK_PAGES = 50


def _follow_next_links(
    source: Source,
    query: dict[str, str],
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> list[dict[str, Any]]:
    """Read every page by following the next-page URL the payload names."""
    assert source.records_path and source.next_link
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    url: str | None = None
    for _ in range(MAX_LINK_PAGES):
        if url is None:
            raw = _load_url(source, query, fixtures_dir, http)
        else:
            raw = get_payload(url, fixtures_dir, http)
        payload = json.loads(raw)
        chunk, _total = _records_page(payload, source.records_path)
        rows.extend(chunk)
        found = get_by_dotted_path(payload, source.next_link)
        if not isinstance(found, str) or not found.strip():
            return rows
        url = found.strip()
        if url in seen:
            raise ValueError(f"REST paging cycle at {url}")
        seen.add(url)
    raise ValueError(f"REST paging exceeded {MAX_LINK_PAGES} pages")


def _attach_included(rows: list[dict[str, Any]], included: Any) -> None:
    """Resolve JSON:API relationships against the payload's ``included`` list.

    A record that has ``relationships`` gets ``_related.<name>`` set to the
    attributes of the included resource it points to (a list for to-many
    relationships), so mappings can read e.g. ``_related.field_image.uri.url``.
    Payloads without ``included`` are left untouched.
    """
    if not isinstance(included, list):
        return
    index = {
        (item.get("type"), item.get("id")): item.get("attributes") or {}
        for item in included
        if isinstance(item, dict)
    }
    for row in rows:
        relationships = row.get("relationships")
        if not isinstance(relationships, dict):
            continue
        related: dict[str, Any] = {}
        for name, rel in relationships.items():
            data = rel.get("data") if isinstance(rel, dict) else None
            if isinstance(data, dict):
                found = index.get((data.get("type"), data.get("id")))
                if found is not None:
                    related[name] = found
            elif isinstance(data, list):
                items = [index.get((d.get("type"), d.get("id"))) for d in data]
                items = [item for item in items if item is not None]
                if items:
                    related[name] = items
        if related:
            row["_related"] = related


def _records_page(
    payload: Any, records_path: str
) -> tuple[list[dict[str, Any]], int | None]:
    if not isinstance(payload, dict):
        raise TypeError("REST payload must be a JSON object")
    if payload.get("error") is True:
        raise ValueError("REST payload error")
    meta = payload.get("meta")
    if isinstance(meta, dict) and meta.get("error") is True:
        raise ValueError("REST payload error")
    rows = flatten_records(payload, records_path)
    _attach_included(rows, payload.get("included"))
    total: int | None = None
    if isinstance(meta, dict) and isinstance(meta.get("total"), int):
        total = meta["total"]
    return rows, total


def _records_from_object(payload: Any, records_path: str) -> list[dict[str, Any]]:
    rows, total = _records_page(payload, records_path)
    if total is not None and total > len(rows):
        raise ValueError("REST payload is truncated (meta.total)")
    return rows
