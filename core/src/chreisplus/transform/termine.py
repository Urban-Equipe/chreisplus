from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from selectolax.parser import HTMLParser


@dataclass(frozen=True)
class TerminResult:
    start: str | None
    ende: str | None
    wiederholung: str | None


class TerminError(ValueError):
    pass


@dataclass(frozen=True)
class _Termin:
    weekday: str
    date: datetime
    start_time: str
    end_time: str | None


_WEEKDAYS = {
    "Mo": "montags",
    "Di": "dienstags",
    "Mi": "mittwochs",
    "Do": "donnerstags",
    "Fr": "freitags",
    "Sa": "samstags",
    "So": "sonntags",
}
_ZURICH = ZoneInfo("Europe/Zurich")
_TIME_RANGE = re.compile(
    r"(?P<start>\d{1,2}(?:[:.]\d{2})?)(?:\s*[–-]\s*(?P<end>\d{1,2}(?:[:.]\d{2})?))?"
)
_KARTE_DATE = re.compile(r"(?P<day>\d{1,2})\.(?P<month>\d{1,2})\.(?P<year>\d{4})")


def apply_termine(
    *,
    termine_html: str | None,
    nextdate2: str | None = None,
    nextdate: str | None = None,
    karte_datum: str | None = None,
) -> TerminResult:
    """Parse GZ appointment data into canonical local wall-time fields."""
    termine, data_row_count = _parse_rows(termine_html)
    if not termine:
        fallback = _parse_fallback(nextdate2) or _parse_fallback(nextdate)
        if fallback is not None:
            return TerminResult(
                start=fallback.isoformat(timespec="seconds"),
                ende=None,
                wiederholung=None,
            )
        card = _parse_karte_datum(karte_datum)
        if card is None:
            raise TerminError("no usable dates")
        start, ende = card
        return TerminResult(start=start, ende=ende, wiederholung=None)

    if len(termine) == 1 and data_row_count == 1:
        termin = termine[0]
        return TerminResult(
            start=_combine(termin.date, termin.start_time),
            ende=_combine(termin.date, termin.end_time) if termin.end_time else None,
            wiederholung=None,
        )

    first = termine[0]
    same_rhythm = data_row_count == len(termine) and all(
        termin.weekday == first.weekday
        and termin.start_time == first.start_time
        and termin.end_time == first.end_time
        for termin in termine[1:]
    )
    if same_rhythm:
        weekday = _WEEKDAYS[first.weekday]
        time_range = first.start_time
        if first.end_time:
            time_range += f"–{first.end_time}"
        summary = f"{weekday} {time_range} · {data_row_count} Termine"
    else:
        ordered = sorted(termine, key=lambda termin: termin.date)
        summary = (
            f"mehrere Termine ({data_row_count}) · "
            f"{ordered[0].date:%d.%m.%Y}–{ordered[-1].date:%d.%m.%Y}"
        )
    return TerminResult(start=None, ende=None, wiederholung=summary)


def _parse_rows(termine_html: str | None) -> tuple[list[_Termin], int]:
    if not termine_html:
        return [], 0

    termine: list[_Termin] = []
    data_row_count = 0
    for row in HTMLParser(termine_html).css("tr"):
        cells = [cell.text(strip=True) for cell in row.css("td")]
        if len(cells) < 3:
            continue
        data_row_count += 1
        weekday = cells[0].rstrip(".").strip()
        match = _TIME_RANGE.search(cells[2].replace("Uhr", "").strip())
        if weekday not in _WEEKDAYS or match is None:
            continue
        try:
            date = datetime.strptime(cells[1].strip(), "%d.%m.%Y")  # noqa: DTZ007
        except ValueError:
            continue
        termine.append(
            _Termin(
                weekday=weekday,
                date=date,
                start_time=match.group("start"),
                end_time=match.group("end"),
            )
        )
    return termine, data_row_count


def _as_zurich(parsed: datetime) -> datetime:
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=_ZURICH)
    return parsed.astimezone(_ZURICH)


def _parse_fallback(value: str | None) -> datetime | None:
    if not value or not value.strip():
        return None
    candidate = value.strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(candidate)
    except ValueError:
        for format_ in ("%d.%m.%Y %H:%M", "%d.%m.%Y, %H:%M"):
            try:
                return _as_zurich(datetime.strptime(candidate, format_))  # noqa: DTZ007
            except ValueError:
                continue
        return None
    return _as_zurich(parsed)


def _parse_karte_datum(value: str | None) -> tuple[str, str | None] | None:
    if not value or not value.strip():
        return None
    text = value.replace("\xa0", " ")
    date_match = _KARTE_DATE.search(text)
    if date_match is None:
        return None
    try:
        date = datetime(  # noqa: DTZ001
            int(date_match.group("year")),
            int(date_match.group("month")),
            int(date_match.group("day")),
        )
    except ValueError:
        return None
    time_match = _TIME_RANGE.search(text[date_match.end() :])
    if time_match is None:
        return _combine(date, "00:00"), None
    start = _combine(date, time_match.group("start"))
    end_clock = time_match.group("end")
    ende = _combine(date, end_clock) if end_clock else None
    if ende is not None:
        start_dt = datetime.fromisoformat(start).astimezone(_ZURICH)
        ende_dt = datetime.fromisoformat(ende).astimezone(_ZURICH)
        if ende_dt < start_dt:
            ende = (ende_dt + timedelta(days=1)).isoformat(timespec="seconds")
    return start, ende


def _normalize_clock(clock: str) -> str:
    clock = clock.replace(".", ":")
    if ":" not in clock:
        return f"{int(clock):02d}:00"
    hour, minute = clock.split(":", 1)
    return f"{int(hour):02d}:{minute}"


def _combine(date: datetime, clock: str) -> str:
    clock = _normalize_clock(clock)
    if clock == "24:00":
        naive = datetime.combine(date.date(), datetime.min.time()) + timedelta(days=1)
        return _as_zurich(naive).isoformat(timespec="seconds")
    time = datetime.strptime(clock, "%H:%M").time()  # noqa: DTZ007
    naive = datetime.combine(date.date(), time)
    return _as_zurich(naive).isoformat(timespec="seconds")


_DAY_NAMES = tuple(_WEEKDAYS.values())


def apply_occurrences(occurrences: list[dict] | None) -> TerminResult:
    parsed: list[tuple[datetime, datetime | None]] = []
    seen: set[tuple[str, str | None]] = set()
    for item in occurrences or []:
        if not isinstance(item, dict):
            continue
        start_raw = item.get("start")
        if start_raw is None or not str(start_raw).strip():
            continue
        start = _parse_fallback(str(start_raw))
        if start is None:
            continue
        ende_raw = item.get("ende")
        ende = (
            _parse_fallback(str(ende_raw))
            if ende_raw is not None and str(ende_raw).strip()
            else None
        )
        key = (
            start.isoformat(timespec="seconds"),
            None if ende is None else ende.isoformat(timespec="seconds"),
        )
        if key in seen:
            continue
        seen.add(key)
        parsed.append((start, ende))
    parsed.sort(key=lambda pair: pair[0])
    if not parsed:
        raise TerminError("no usable dates")
    if len(parsed) == 1:
        start, ende = parsed[0]
        return TerminResult(
            start=start.isoformat(timespec="seconds"),
            ende=None if ende is None else ende.isoformat(timespec="seconds"),
            wiederholung=None,
        )
    first_start, first_ende = parsed[0]

    def clock(value: datetime) -> tuple[int, int]:
        return (value.hour, value.minute)

    same = all(
        occ[0].weekday() == first_start.weekday()
        and clock(occ[0]) == clock(first_start)
        and (
            (occ[1] is None and first_ende is None)
            or (
                occ[1] is not None
                and first_ende is not None
                and clock(occ[1]) == clock(first_ende)
            )
        )
        for occ in parsed
    )
    if same:
        time_range = first_start.strftime("%H:%M")
        if first_ende is not None:
            time_range += f"–{first_ende.strftime('%H:%M')}"
        summary = (
            f"{_DAY_NAMES[first_start.weekday()]} {time_range} · {len(parsed)} Termine"
        )
    else:
        last = parsed[-1][0]
        summary = (
            f"mehrere Termine ({len(parsed)}) · "
            f"{first_start:%d.%m.%Y}–{last:%d.%m.%Y}"
        )
    return TerminResult(start=None, ende=None, wiederholung=summary)
