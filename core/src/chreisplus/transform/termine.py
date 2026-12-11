from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from itertools import pairwise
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
    r"(?<!\d)(?P<start>\d{1,2}(?:[:.]\d{2})?)(?!\d)"
    r"(?:\s*(?:uhr\s*)?(?:[–—−-]|bis)\s*(?:ca\.?\s*)?(?P<end>\d{1,2}(?:[:.]\d{2})?)(?!\d))?",
    re.IGNORECASE,
)
_KARTE_DATE = re.compile(r"(?P<day>\d{1,2})\.(?P<month>\d{1,2})\.(?P<year>\d{4})")
_SHORT_YEAR = re.compile(r"(?P<day>\d{1,2})\.(?P<month>\d{1,2})\.(?P<year>\d{2})(?!\d)")
_SHORT_DM = re.compile(r"(?P<day>\d{1,2})\.(?P<month>\d{1,2})\.(?!\d)")
_DAY_BIS_MONTH = re.compile(
    r"(?P<day>\d{1,2})\.?\s+bis\s+(?P<end_day>\d{1,2})\.?\s+(?P<month>\d{1,2})\.(?!\d)"
)
_YEAR_WORD = re.compile(r"\b(20\d{2})\b")
_DAY_RANGE_NAMED = re.compile(
    r"(?<![\d.:])(?P<day>\d{1,2})\.\s*(?:bis|[–—−/-])\s*(?P<end_day>\d{1,2})\.?\s*"
    r"(?P<month>[A-Za-zÄÖÜäöü]+)\.?(?:\s+(?P<year>\d{4}))?",
    re.IGNORECASE,
)
# "1…" or "18.3..." is a teaser cut off mid-number, not a clock.
_CUT_OFF = re.compile(r"[.:]?\d?\s*(?:…|\.{2,})")
_FULL_CLOCK = re.compile(r"[.:]\d{2}$")
_SHARED_UHR = re.compile(
    r"\s*(?:\+|&|und)\s*\d{1,2}(?:[:.]\d{2})?\s*uhr\b", re.IGNORECASE
)
_SLOT_JOIN = re.compile(r"\s*(?:uhr\b)?\s*(?:\+|&|\bund\b)\s*", re.IGNORECASE)
_DAY_UND_NAMED = re.compile(
    r"(?P<day>\d{1,2})\.\s+und\s+(?:[A-Za-zÄÖÜäöü]+,\s*)?"
    r"(?P<end_day>\d{1,2})\.?\s+(?P<month>[A-Za-zÄÖÜäöü]+)\.?"
    r"(?:\s+(?P<year>\d{4}))?",
    re.IGNORECASE,
)
_CLOCK_STOP = re.compile(
    r"\b(?!(?:uhr|um|zeit|bis)\b)[A-Za-zÄÖÜäöü]{3,}",
    re.IGNORECASE,
)
# "3. Dezember", "3 Dezember" and "3.Dezember" (no space after the dot)
_NAMED_DATE = re.compile(
    r"(?P<day>\d{1,2})(?:\.\s*|\s+)(?P<month>[A-Za-zäöüÄÖÜ]+)\.?(?:\s+(?P<year>\d{4}))?"
)
_RECURRENCE = re.compile(r"\b(?:jeweils|jeden|jede)\b", re.IGNORECASE)
_MONTHS = {
    "januar": 1,
    "jan": 1,
    "februar": 2,
    "feb": 2,
    "märz": 3,
    "mär": 3,
    "maerz": 3,
    "mar": 3,
    "april": 4,
    "apr": 4,
    "mai": 5,
    "juni": 6,
    "jun": 6,
    "juli": 7,
    "jul": 7,
    "august": 8,
    "aug": 8,
    "september": 9,
    "sep": 9,
    "sept": 9,
    "oktober": 10,
    "okt": 10,
    "november": 11,
    "nov": 11,
    "dezember": 12,
    "dez": 12,
}


def apply_termine(
    *,
    termine_html: str | None,
    nextdate2: str | None = None,
    nextdate: str | None = None,
    karte_datum: str | None = None,
    today: date | None = None,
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
        card = _parse_karte_datum(
            karte_datum,
            today=today or datetime.now(_ZURICH).date(),
        )
        if card is None:
            raise TerminError("no usable dates")
        return card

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
        summary = f"{weekday} {time_range} | {data_row_count} Termine"
    else:
        ordered = sorted(termine, key=lambda termin: termin.date)
        summary = (
            f"mehrere Termine ({data_row_count}) | "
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


_DATE_ONLY = re.compile(r"\d{4}-\d{2}-\d{2}")


def as_local_iso(value: object, zone: str) -> object:
    """A start/ende without a UTC offset, read as wall-clock time in ``zone``.

    A date-only value (an all-day date) has no clock and stays as it is.
    """
    if not isinstance(value, str) or _DATE_ONLY.fullmatch(value.strip()):
        return value
    try:
        parsed = datetime.fromisoformat(value.strip())
    except ValueError:
        return value
    if parsed.tzinfo is not None:
        return value
    return parsed.replace(tzinfo=ZoneInfo(zone)).isoformat(timespec="seconds")


_COMPACT_DATE = re.compile(
    r"(?P<year>(?:19|20)\d{2})(?P<month>[01]\d)(?P<day>[0-3]\d)(?!\d)"
)
_FULL_YEAR = re.compile(r"(?<!\d)(?:19|20)\d{2}(?!\d)")


_OPEN_YEAR_SPAN = re.compile(
    r"(?<![\d.])(?P<day>\d{1,2})\.(?P<month>\d{1,2})\."
    r"(?P<gap>\s*(?:[–—−-]|bis)\s*)"
    r"(?=(?P<end_day>\d{1,2})\.(?P<end_month>\d{1,2})\.(?P<year>\d{4})(?!\d))",
    re.IGNORECASE,
)


def _fill_span_year(match: re.Match[str]) -> str:
    # "20.12. - 10.01.2027": the first date has no year of its own and lies
    # before the end, so it is in the end's year, or the year before.
    year = int(match["year"])
    month, end_month = int(match["month"]), int(match["end_month"])
    if month > end_month or (
        month == end_month and int(match["day"]) > int(match["end_day"])
    ):
        year -= 1
    return f"{match['day']}.{match['month']}.{year}{match['gap']}"


def _parse_karte_datum(value: str | None, *, today: date) -> TerminResult | None:
    if not value or not value.strip():
        return None
    text = html.unescape(value).replace("\xa0", " ").strip()
    text = _OPEN_YEAR_SPAN.sub(_fill_span_year, text)
    compact = _COMPACT_DATE.match(text)
    if compact is not None:
        # A leading yyyymmdd (a data-date attribute) dates the clock after it;
        # when the rest names its own full date ("1.–23. Dezember 2026"), the
        # rest is the more exact one.
        rest = text[compact.end() :]
        if _FULL_YEAR.search(rest):
            own = _parse_karte_datum(rest, today=today)
            if own is not None and own.start is not None:
                return own
        text = f"{int(compact['day'])}.{int(compact['month'])}.{compact['year']}{rest}"
    dates = list(_KARTE_DATE.finditer(text))
    if dates:
        return _numeric_span(text, dates)
    short_years = list(_SHORT_YEAR.finditer(text))
    if short_years:
        return _short_year_span(text, short_years)
    day_span = _DAY_BIS_MONTH.search(text)
    if day_span is not None:
        return _day_bis_month(text, day_span, today)
    named_range = _day_range_named(text, today)
    if named_range is not None:
        return named_range
    und_span = _DAY_UND_NAMED.search(text)
    if und_span is not None:
        parsed = _day_und_named(text, und_span, today)
        if parsed is not None:
            return parsed
    short_dm = _SHORT_DM.search(text)
    if short_dm is not None:
        parsed = _clocks_for(text, short_dm.end(), _date_from_dm(text, short_dm, today))
        return None if parsed is None else parsed
    named = _named_dates(text)
    if named:
        return _named_span(text, named, today)
    if _RECURRENCE.search(text):
        return TerminResult(start=None, ende=None, wiederholung=" ".join(text.split()))
    return None


def _numeric_span(text: str, dates: list[re.Match[str]]) -> TerminResult | None:
    start_date = _date_from_numeric(dates[0])
    if len(dates) > 1 and _is_range_gap(text[dates[0].end() : dates[1].start()]):
        end_date = _date_from_numeric(dates[1])
        if start_date is None or end_date is None:
            return None
        start_clock, end_clock = _span_clocks(
            text[dates[0].end() : dates[1].start()],
            text[dates[1].end() :],
        )
        return _date_span(start_date, end_date, start_clock, end_clock)
    return _clocks_for(text, dates[0].end(), start_date)


def _short_year_span(text: str, dates: list[re.Match[str]]) -> TerminResult | None:
    start_date = _date_from_short(dates[0])
    if len(dates) > 1 and _is_range_gap(text[dates[0].end() : dates[1].start()]):
        end_date = _date_from_short(dates[1])
        if start_date is None or end_date is None:
            return None
        start_clock, end_clock = _span_clocks(
            text[dates[0].end() : dates[1].start()],
            text[dates[1].end() :],
        )
        return _date_span(start_date, end_date, start_clock, end_clock)
    return _clocks_for(text, dates[0].end(), start_date)


def _date_from_short(match: re.Match[str]) -> datetime | None:
    # ponytail: two-digit years are 20xx; 1999 would need four digits
    return _safe_date(
        2000 + int(match.group("year")),
        int(match.group("month")),
        int(match.group("day")),
    )


def _is_range_gap(gap: str) -> bool:
    # A bare space is two dates, not a span. A dash or "bis" is a span, even with a clock in the gap.
    cleaned = re.sub(r"\d{1,2}[:.]\d{2}", " ", gap)
    cleaned = re.sub(r"[,:]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return bool(re.fullmatch(r"bis|[–—−-]", cleaned, re.IGNORECASE))


def _day_und_named(text: str, match: re.Match[str], today: date) -> TerminResult | None:
    month_name = match.group("month").lower()
    month = _MONTHS.get(month_name)
    if month is None:
        return None
    year_text = match.group("year")
    year = (
        int(year_text)
        if year_text
        else _year_in_text(text, month, int(match.group("day")), today)
    )
    start_date = _safe_date(year, month, int(match.group("day")))
    end_date = _safe_date(year, month, int(match.group("end_day")))
    if start_date is None or end_date is None:
        return None
    return _date_span(start_date, end_date, None, None)


def _day_bis_month(text: str, match: re.Match[str], today: date) -> TerminResult | None:
    month = int(match.group("month"))
    year = _year_in_text(text, month, int(match.group("day")), today)
    start_date = _safe_date(year, month, int(match.group("day")))
    end_date = _safe_date(year, month, int(match.group("end_day")))
    if start_date is None or end_date is None:
        return None
    return _date_span(start_date, end_date, None, None)


def _day_range_named(text: str, today: date) -> TerminResult | None:
    """ "14. bis 16. Dezember" or "27. -29. November 2026": one span in one month."""
    first_named = next(iter(_named_dates(text)), None)
    for match in _DAY_RANGE_NAMED.finditer(text):
        month = _MONTHS.get(match.group("month").lower())
        if month is None:
            continue
        if first_named is not None and first_named[0].start() < match.start():
            return None
        day, end_day = int(match.group("day")), int(match.group("end_day"))
        year = (
            int(match.group("year"))
            if match.group("year")
            else _year_in_text(text, month, day, today)
        )
        start_date = _safe_date(year, month, day)
        end_date = _safe_date(year, month, end_day)
        if start_date is None or end_date is None or end_date < start_date:
            return None
        start_clock, end_clock = _span_clocks("", _clock_window(text[match.end() :]))
        return _date_span(start_date, end_date, start_clock, end_clock)
    return None


def _date_from_dm(text: str, match: re.Match[str], today: date) -> datetime | None:
    month, day = int(match.group("month")), int(match.group("day"))
    return _safe_date(_year_in_text(text, month, day, today), month, day)


def _year_in_text(text: str, month: int, day: int, today: date) -> int:
    # The page heading is appended after the line, so the last year wins.
    found = list(_YEAR_WORD.finditer(text))
    if not found:
        return _next_year(month, day, today)
    return int(found[-1].group(1))


def _date_from_numeric(date_match: re.Match[str]) -> datetime | None:
    try:
        return datetime(  # noqa: DTZ001
            int(date_match.group("year")),
            int(date_match.group("month")),
            int(date_match.group("day")),
        )
    except ValueError:
        return None


def _named_dates(text: str) -> list[tuple[re.Match[str], int, int, int | None]]:
    found: list[tuple[re.Match[str], int, int, int | None]] = []
    for match in _NAMED_DATE.finditer(text):
        month = _MONTHS.get(match.group("month").lower())
        if month is None:
            continue
        year = int(match.group("year")) if match.group("year") else None
        found.append((match, int(match.group("day")), month, year))
    return found


def _next_year(month: int, day: int, today: date) -> int:
    # ponytail: yearless day-month rolls to the next occurrence; a stale past listing jumps a year
    try:
        if date(today.year, month, day) >= today:
            return today.year
    except ValueError:
        return today.year + 1
    return today.year + 1


def _named_span(
    text: str,
    named: list[tuple[re.Match[str], int, int, int | None]],
    today: date,
) -> TerminResult | None:
    first_match, first_day, first_month, first_year = named[0]
    second_match = named[1][0] if len(named) > 1 else None
    gap = text[first_match.end() : second_match.start()] if second_match else ""
    if second_match is not None and _is_range_gap(gap):
        _, last_day, last_month, last_year = named[1]
        if first_year is None and last_year is None:
            year = _year_in_text(text, first_month, first_day, today)
            end_year = (
                year if (last_month, last_day) >= (first_month, first_day) else year + 1
            )
        else:
            year = first_year or last_year
            end_year = last_year or first_year
            if year is None or end_year is None:
                return None
            if first_year is None and (first_month, first_day) > (last_month, last_day):
                year -= 1
            if last_year is None and (last_month, last_day) < (first_month, first_day):
                end_year += 1
        start_date = _safe_date(year, first_month, first_day)
        end_date = _safe_date(end_year, last_month, last_day)
        if start_date is None or end_date is None:
            return None
        start_clock, end_clock = _span_clocks(gap, text[second_match.end() :])
        return _date_span(start_date, end_date, start_clock, end_clock)
    year = first_year or next((item[3] for item in named[1:] if item[3]), None)
    if year is None:
        # "Die 1. August - Feier 2026": a year stated anywhere beats the roll-forward.
        year = _year_in_text(text, first_month, first_day, today)
    date = _safe_date(year, first_month, first_day)
    return None if date is None else _clocks_for(text, first_match.end(), date)


def _safe_date(year: int, month: int, day: int) -> datetime | None:
    try:
        return datetime(year, month, day)  # noqa: DTZ001
    except ValueError:
        return None


def _clock_window(rest: str) -> str:
    """The clocks right after a date, up to the first word of prose."""
    stop = _CLOCK_STOP.search(rest)
    return rest if stop is None else rest[: stop.start()]


def _clocks_for(text: str, after: int, date: datetime | None) -> TerminResult | None:
    if date is None:
        return None
    rest = text[after:]
    window = _clock_window(rest)
    time_match = _TIME_RANGE.search(window)
    if time_match is not None and not _clock_token(time_match, rest):
        time_match = None
    slots = [] if time_match is None else _more_slots(time_match, rest)
    if time_match is None:
        time_match = _explicit_time(rest)
    if time_match is None:
        return TerminResult(start=_combine(date, "00:00"), ende=None, wiederholung=None)
    series = _slot_series(date, [time_match, *slots]) if slots else None
    if series is not None:
        return series
    start, ende = _slot(date, time_match)
    return TerminResult(start=start, ende=ende, wiederholung=None)


def _slot(date: datetime, match: re.Match[str]) -> tuple[str, str | None]:
    start = _combine(date, match.group("start"))
    end_clock = match.group("end")
    ende = _combine(date, end_clock) if end_clock else None
    if ende is not None:
        start_dt = datetime.fromisoformat(start).astimezone(_ZURICH)
        ende_dt = datetime.fromisoformat(ende).astimezone(_ZURICH)
        if ende_dt < start_dt:
            ende = (ende_dt + timedelta(days=1)).isoformat(timespec="seconds")
    return start, ende


def _more_slots(first: re.Match[str], rest: str) -> list[re.Match[str]]:
    """Further clocks joined to the first by "+", "&" or "und" on the same day."""
    slots: list[re.Match[str]] = []
    position = first.end()
    while True:
        joint = _SLOT_JOIN.match(rest, position)
        if joint is None:
            return slots
        slot = _TIME_RANGE.match(rest, joint.end())
        if slot is None or not _clock_token(slot, rest):
            return slots
        slots.append(slot)
        position = slot.end()


def _slot_series(date: datetime, matches: list[re.Match[str]]) -> TerminResult | None:
    """Same-day slots as one RRULE: "12:15–12:48 + 17:00–17:33 Uhr".

    The agenda and the .ics expand it; a written text would hide the date in search.
    """
    slots = [_slot(date, match) for match in matches]
    starts = [datetime.fromisoformat(start) for start, _ in slots]
    durations = {
        None if ende is None else datetime.fromisoformat(ende) - start
        for start, (_, ende) in zip(starts, slots, strict=True)
    }
    gaps = {later - earlier for earlier, later in pairwise(starts)}
    if len(durations) != 1 or len(gaps) != 1:
        # ponytail: unevenly spaced or unequal slots keep only the first
        return None
    gap_minutes = int(next(iter(gaps)).total_seconds() // 60)
    if gap_minutes <= 0:
        return None
    start, ende = slots[0]
    return TerminResult(
        start=start,
        ende=ende,
        wiederholung=f"FREQ=MINUTELY;INTERVAL={gap_minutes};COUNT={len(slots)}",
    )


def _clock_token(match: re.Match[str], text: str) -> bool:
    last = match.group("end") or match.group("start")
    # "19:00..." is a whole clock before the cut; "1…" may have been "18:30".
    if not _FULL_CLOCK.search(last) and _CUT_OFF.match(text, match.end()):
        return False
    token = match.group("start")
    followed_by_uhr = re.match(r"\s*uhr\b", text[match.end() :], re.IGNORECASE)
    if match.group("end") or ":" in token or "." in token or followed_by_uhr:
        return True
    rest = text[match.end() :]
    if _SHARED_UHR.match(rest):
        return True  # "14 und 16 Uhr"
    # "25. September" is the next date, not 25:00.
    return re.match(r"\s*\.?\s*[A-Za-zÄÖÜäöü]{3,}", rest) is None


def _date_span(
    start_date: datetime,
    end_date: datetime,
    start_clock: str | None,
    end_clock: str | None,
) -> TerminResult:
    """A range with no end clock runs through the named last day.

    Readers treat midnight as the start of that day, so the stored end is the
    next midnight. A clock written in the text, including 00:00, stays put.
    """
    if end_clock is None:
        end_date += timedelta(days=1)
        end_clock = "00:00"
    return TerminResult(
        start=_combine(start_date, start_clock or "00:00"),
        ende=_combine(end_date, end_clock),
        wiederholung=None,
    )


def _span_clocks(gap: str, after: str) -> tuple[str | None, str | None]:
    start_clock = _explicit_time(gap)
    end_clock = _explicit_time(after)
    if start_clock is None and end_clock is not None and end_clock.group("end"):
        # "05.09.2026 – 05.12.2026 14:00 — 18:00": daily hours, not an end clock.
        return end_clock.group("start"), end_clock.group("end")
    return (
        start_clock.group("start") if start_clock else None,
        end_clock.group("start") if end_clock else None,
    )


def _explicit_time(text: str) -> re.Match[str] | None:
    """A clock after prose must look like a time, not a bare room or Kreis number."""
    for match in _TIME_RANGE.finditer(text):
        if _clock_token(match, text):
            return match
    return None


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
    try:
        time = datetime.strptime(clock, "%H:%M").time()  # noqa: DTZ007
    except ValueError as exc:
        raise TerminError(f"invalid clock {clock}") from exc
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
            f"{_DAY_NAMES[first_start.weekday()]} {time_range} | {len(parsed)} Termine"
        )
    else:
        last = parsed[-1][0]
        summary = (
            f"mehrere Termine ({len(parsed)}) | {first_start:%d.%m.%Y}–{last:%d.%m.%Y}"
        )
    return TerminResult(start=None, ende=None, wiederholung=summary)


_TITLE_TOKEN = re.compile(
    r"\s*(?:"
    r"(?P<sep>[•|,+&–—−-])"
    r"|(?P<dm>\d{1,2}\.\d{1,2}\.(?:\d{2,4})?)"
    r"|(?P<clock>\d{1,2}[:.]\d{2})"
    r"|(?P<day>\d{1,2}\.)"
    r"|(?P<number>\d{1,4})(?![\d.A-Za-zÄÖÜäöü])"
    r"|(?P<word>[A-Za-zÄÖÜäöü]+(?:/[A-Za-zÄÖÜäöü]+)*)\.?"
    r")"
)
_TITLE_WEEKDAYS = {
    "mo", "di", "mi", "do", "fr", "sa", "so",
    "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag",
}  # fmt: skip
_TITLE_GLUE = {"uhr", "bis", "und", "ab", "um", "am"}
_TITLE_LEAD = re.compile(r"^[\s|:,;–—−-]+")
_TITLE_CLOCK_NEXT = re.compile(r"\s*(?:uhr\b|h\b|bis\b|[–—−-])", re.IGNORECASE)
_TITLE_MORE = re.compile(r"\s*\[(?:mehr|more|weiterlesen)\]\s*$", re.IGNORECASE)


def titel_ohne_termin(value: object) -> str:
    """The title once its leading date and clock are cut off.

    "• DI 12. Jan. 2027 12:15–12:48 Uhr | Vortrag" -> "Vortrag",
    "Fr/Sa, 3. bis 4. 7. Seefeldfest [mehr]" -> "Seefeldfest". A title without a
    leading date stays as it is, and "1. Augustfeier" keeps its "1.".
    """
    text = " ".join(html.unescape(str(value)).replace("\xa0", " ").split())
    text = _TITLE_MORE.sub("", text)
    head, bar, tail = text.partition(" | ")
    if bar and tail.strip() and _date_prefix_end(head) is not None:
        # "DO 25. Feb. 19–21 im «Tür & Tor» | Quartier-Austausch": the place sits left.
        return _tidy_title(tail) or text
    cut = _date_prefix_end(text)
    if cut is None:
        return text
    return _tidy_title(text[cut:]) or text


def _tidy_title(text: str) -> str:
    rest = _TITLE_LEAD.sub("", text).strip()
    if rest.endswith(".") and not rest.endswith(".."):
        rest = rest[:-1].rstrip()
    return rest


def _date_prefix_end(text: str) -> int | None:
    """Where a leading weekday, date and clock block ends; None without a date."""
    position = 0
    cut = 0
    pending_day: int | None = None  # start of a "12." still waiting for its month
    after_range = False
    saw_date = False
    while True:
        token = _TITLE_TOKEN.match(text, position)
        if token is None:
            break
        kind = token.lastgroup
        joins_range = False
        if kind == "word":
            words = token.group("word").lower().split("/")
            compound = text[token.end("word") : token.end("word") + 1] == "-"
            if (
                len(words) == 1
                and words[0] in _MONTHS
                and pending_day is not None
                and not compound
            ):
                pending_day = None
                saw_date = True
            elif len(words) == 1 and words[0] in _TITLE_GLUE:
                joins_range = words[0] == "bis"
                if joins_range:
                    pending_day = None
            elif not all(word in _TITLE_WEEKDAYS for word in words):
                break
        elif kind == "day":
            if pending_day is not None:
                pending_day = None  # "4. 7.": the second number is the month
                saw_date = True
            else:
                pending_day = token.start("day")
        elif kind == "sep":
            joins_range = token.group("sep") in "–—−-"
            if joins_range:
                pending_day = None
        elif kind == "number":
            number = token.group("number")
            year = len(number) == 4
            clock = after_range or _TITLE_CLOCK_NEXT.match(text, token.end())
            if not (year or clock):
                break
        elif kind == "dm":
            saw_date = True
        after_range = joins_range
        position = token.end()
        if pending_day is None:
            cut = position
    if pending_day is not None:
        # "1. Augustfeier": a day number without a month belongs to the title.
        cut = min(cut, pending_day)
    if not saw_date or cut == 0:
        return None
    return cut


_LIST_TOKEN = re.compile(
    r"(?<![\d.])(?P<numeric>\d{1,2}\.\d{1,2}\.(?:19|20)\d{2})(?!\d)"
    r"|(?P<year>(?<!\d)(?:19|20)\d{2}(?!\d))"
    r"|(?P<days>(?<![\d.])\d{1,2}\.(?:\s*/\s*\d{1,2}\.)*)\s*(?P<month>[A-Za-zÄÖÜäöü]+)",
)


def _safe_date_numeric(value: str) -> date | None:
    day, month, year = (int(part) for part in value.split("."))
    try:
        return date(year, month, day)
    except ValueError:
        return None


def termin_liste_daten(value: str | None, *, today: date | None = None) -> list[date]:
    """Every date of a written list, in page order, without repeats.

    "2026 24./31. OKTOBER 14. NOVEMBER 2027 16. JANUAR" is four days, and so
    is "24.10.2026, 31.10.2026, 14.11.2026" for numeric dates with a year
    (a clock after the date is ignored). A year heading holds for the dates after it; a date before any year rolls forward
    to its next occurrence. Words that are not months are skipped.
    """
    if not value or not value.strip():
        return []
    text = html.unescape(value).replace("\xa0", " ")
    reference = today or datetime.now(_ZURICH).date()
    year: int | None = None
    days: list[date] = []
    for token in _LIST_TOKEN.finditer(text):
        if token.group("numeric"):
            on = _safe_date_numeric(token.group("numeric"))
            if on is not None:
                year = on.year
                if on not in days:
                    days.append(on)
            continue
        if token.group("year"):
            year = int(token.group("year"))
            continue
        month = _MONTHS.get(token.group("month").lower())
        if month is None:
            continue
        for raw_day in re.findall(r"\d{1,2}", token.group("days")):
            day = int(raw_day)
            on = _safe_date(year or _next_year(month, day, reference), month, day)
            if on is not None and on.date() not in days:
                days.append(on.date())
    return days
