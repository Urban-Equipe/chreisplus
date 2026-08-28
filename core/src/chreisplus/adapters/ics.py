from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
from typing import Any

from icalendar import Calendar

from chreisplus.adapters.files import read_payload
from chreisplus.register.models import Source

_KEYS = ("uid", "summary", "description", "dtstart", "dtend", "url", "location")


def _to_str(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def fetch(source: Source, fixtures_dir: Path) -> list[dict[str, Any]]:
    raw = read_payload(source, fixtures_dir)
    calendar = Calendar.from_ical(raw)
    rows: list[dict[str, Any]] = []
    for component in calendar.walk():
        if component.name != "VEVENT":
            continue
        row: dict[str, Any] = {}
        for key in _KEYS:
            prop = component.get(key.upper())
            if prop is None:
                continue
            row[key] = _to_str(prop.dt if hasattr(prop, "dt") else prop)
        rows.append(row)
    return rows
