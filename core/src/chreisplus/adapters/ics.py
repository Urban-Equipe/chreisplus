from __future__ import annotations

import html
import math
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import unquote
from zoneinfo import ZoneInfo

from icalendar import Calendar
from icalendar.error import BrokenCalendarProperty

from chreisplus.adapters.files import read_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

_KEYS = ("uid", "summary", "description", "dtstart", "dtend", "url", "location")
_TEXT_KEYS = frozenset({"summary", "description", "location"})
_TIME_KEYS = frozenset({"dtstart", "dtend"})
# Only complete, semicolon-terminated references: a bare "&" or "a=1&para=2"
# in a URL stays as written.
_HTML_ENTITY = re.compile(r"&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);")


def _unescape_entities(text: str) -> str:
    """Decode HTML entities some feeds leave in TEXT values (``&amp;``).

    Repeats a few times so doubly encoded ``&amp;amp;`` also comes out as ``&``.
    """
    for _ in range(3):
        decoded = _HTML_ENTITY.sub(lambda m: html.unescape(m.group(0)), text)
        if decoded == text:
            break
        text = decoded
    return text


def _in_zone(value: Any, zone: ZoneInfo | None) -> Any:
    """Re-label a TZID or floating time as wall-clock time in ``zone``.

    For feeds whose TZID is wrong but whose clock times are local; UTC times
    are real instants and stay as they are.
    """
    if zone is None or not isinstance(value, datetime):
        return value
    if value.tzinfo is not None and value.tzname() == "UTC":
        return value
    return value.replace(tzinfo=zone)


def _organizer(component: Any) -> dict[str, str] | None:
    prop = component.get("ORGANIZER")
    if prop is None:
        return None
    params = getattr(prop, "params", None)
    cn = params.get("CN") if params is not None else None
    # Some calendars percent-encode non-ASCII in CN (Sch%C3%BCtze).
    name = unquote(str(cn)).strip() if cn is not None else ""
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
_MEETING_ID = re.compile(r"/meetings/(\d+)")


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


def _decidim_meeting_id(url: str | None) -> str | None:
    if not url:
        return None
    match = _MEETING_ID.search(re.sub(r"\s+", "", url))
    return match.group(1) if match else None


def _geo_coords(component: Any) -> tuple[float, float] | None:
    prop = component.get("GEO")
    if prop is None:
        return None
    try:
        lat_attr = getattr(prop, "latitude", None)
        lon_attr = getattr(prop, "longitude", None)
    except BrokenCalendarProperty:
        return None
    if lat_attr is not None and lon_attr is not None:
        try:
            lat = float(lat_attr)
            lon = float(lon_attr)
        except (TypeError, ValueError):
            return None
    else:
        coords = getattr(prop, "decoded", None)
        if coords is None:
            coords = str(prop.to_ical() if hasattr(prop, "to_ical") else prop).split(
                ";"
            )
        if not isinstance(coords, (list, tuple)) or len(coords) < 2:
            return None
        try:
            lat = float(coords[0])
            lon = float(coords[1])
        except (TypeError, ValueError):
            return None
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    return lat, lon


def _categories(component: Any) -> list[str]:
    """The event's CATEGORIES values, from one or several properties."""
    raw = component.get("CATEGORIES")
    props = raw if isinstance(raw, list) else [raw]
    found: list[str] = []
    for prop in props:
        if prop is None:
            continue
        cats = getattr(prop, "cats", None)
        values = cats if cats is not None else str(prop).split(",")
        for value in values:
            text = _unescape_entities(str(value)).strip()
            if text and text not in found:
                found.append(text)
    return found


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
    zone = ZoneInfo(source.zeitzone) if source.zeitzone else None
    rows: list[dict[str, Any]] = []
    for component in calendar.walk():
        if component.name != "VEVENT":
            continue
        row: dict[str, Any] = {}
        times: dict[str, Any] = {}
        for key in _KEYS:
            prop = component.get(key.upper())
            if prop is None:
                continue
            value = prop.dt if hasattr(prop, "dt") else prop
            if key in _TIME_KEYS:
                value = _in_zone(value, zone)
                times[key] = value
            text = _to_str(value)
            if key in _TEXT_KEYS and text is not None:
                text = _unescape_entities(text)
            row[key] = text
        # Some calendars (WordPress event plugins) write DTEND = DTSTART when
        # no end is known; a zero-length event is no end at all.
        if "dtend" in times and times["dtend"] == times.get("dtstart"):
            del row["dtend"]
        categories = _categories(component)
        if categories:
            row["categories"] = categories
        image = _attach_image(component)
        if image:
            row["attach"] = image
        organizer = _organizer(component)
        if organizer is not None:
            row["organizer"] = organizer
        meeting_id = _decidim_meeting_id(row.get("url"))
        if meeting_id is not None:
            row["id"] = meeting_id
        geo = _geo_coords(component)
        if geo is not None:
            row["lat"], row["lon"] = geo
        rows.append(row)
    return rows
