from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from icalendar import Calendar

from chreisplus.adapters.files import read_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

_KEYS = ("uid", "summary", "description", "dtstart", "dtend", "url", "location")


def _organizer(component: Any) -> dict[str, str] | None:
    prop = component.get("ORGANIZER")
    if prop is None:
        return None
    params = getattr(prop, "params", None)
    cn = params.get("CN") if params is not None else None
    name = str(cn).strip() if cn is not None else ""
    if not name:
        raw = str(prop).strip()
        if raw.lower().startswith("mailto:"):
            mailbox = raw[7:].split("?", 1)[0]
            name = mailbox.split("@", 1)[0].replace(".", " ").strip()
        elif raw:
            name = raw
    if not name:
        return None
    out: dict[str, str] = {"name": name}
    raw = str(prop).strip()
    if raw.lower().startswith("mailto:"):
        out["email"] = raw[7:].split("?", 1)[0]
    return out


_HOUR24 = re.compile(
    rb"^((?:DTSTART|DTEND)[^:\r\n]*:)(\d{8})T24(\d{2})(\d{2})",
    re.MULTILINE,
)


def _normalize_hour_24(raw: bytes) -> bytes:
    """RFC 5545 allows hour 24 as end-of-day; icalendar 6 does not."""

    def repl(match: re.Match[bytes]) -> bytes:
        prefix, ymd, minute, second = match.groups()
        nxt = datetime.strptime(ymd.decode(), "%Y%m%d") + timedelta(days=1)  # noqa: DTZ007
        return prefix + f"{nxt:%Y%m%d}T00{minute.decode()}{second.decode()}".encode()

    return _HOUR24.sub(repl, raw)


def _to_str(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def _attach_image(component: Any) -> str | None:
    raw = component.get("ATTACH")
    props = raw if isinstance(raw, list) else [raw]
    for prop in props:
        if prop is None:
            continue
        params = getattr(prop, "params", None)
        fmt = str(params.get("FMTTYPE", "")).lower() if params is not None else ""
        if fmt and not fmt.startswith("image/"):
            continue
        text = str(prop).strip()
        if text.lower().startswith(("http://", "https://")):
            return text
    return None


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    raw = _normalize_hour_24(read_payload(source, fixtures_dir, http))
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
        image = _attach_image(component)
        if image:
            row["attach"] = image
        organizer = _organizer(component)
        if organizer is not None:
            row["organizer"] = organizer
        rows.append(row)
    return rows
