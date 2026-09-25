from __future__ import annotations

import calendar
import json
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urljoin, urlparse
from zoneinfo import ZoneInfo

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.flatten import flatten_records
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source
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


def _group_key(row: dict[str, Any], merge: dict) -> str | None:
    raw_key = get_by_dotted_path(row, merge["key"])
    if raw_key is None or not str(raw_key).strip():
        return None
    key = str(raw_key)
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
    for variant in variants:
        query = dict(shared)
        query.update(variant.get("params") or {})
        payload = json.loads(_load_url(source, query, fixtures_dir, http))
        if source.records_path:
            chunk = _records_from_object(payload, source.records_path)
        else:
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
            continue
        inject = variant.get("inject") or {}
        rows.extend(_inject(item, inject) for item in chunk)
    if source.merge is None:
        return rows
    merged = _merge_rows(rows, source.merge, source.public_url)
    dropped = drop_keys - exempt_keys
    if not dropped:
        return merged
    return [row for row in merged if row.get("path") not in dropped]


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
