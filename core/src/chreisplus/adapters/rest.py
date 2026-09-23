from __future__ import annotations

import calendar
import json
from datetime import date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.flatten import flatten_records
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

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


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    raw = _load_url(source, _query_map(source, now), fixtures_dir, http)
    payload = json.loads(raw)
    if source.records_path:
        return _records_from_object(payload, source.records_path)
    if not isinstance(payload, list):
        raise TypeError("REST payload must be a JSON array")
    return [item for item in payload if isinstance(item, dict)]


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
