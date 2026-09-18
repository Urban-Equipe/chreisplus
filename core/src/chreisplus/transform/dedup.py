from __future__ import annotations

import math
import re
import unicodedata
from datetime import datetime
from zoneinfo import ZoneInfo

ZURICH = ZoneInfo("Europe/Zurich")
MIXED_TIME_TOLERANCE_S = 30 * 60

NAME_JACCARD_MIN = 0.8
MATCH_RADIUS_M = 75
METRES_PER_DEGREE = 111_320
STOPWORDS = frozenset(
    {
        "spielplatz",
        "park",
        "treff",
        "treffpunkt",
        "quartiertreff",
        "jugendtreff",
        "gz",
    }
)
STREET_CANON = "str"


def _fold_text(titel_de: str) -> str:
    nfkd = unicodedata.normalize("NFKD", titel_de)
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    lowered = stripped.lower().replace("ß", "ss")
    spaced = re.sub(r"[^\w]+", " ", lowered, flags=re.UNICODE)
    return re.sub(r"\s+", " ", spaced).strip()


def name_tokens(titel_de: str) -> frozenset[str]:
    tokens: list[str] = []
    for raw in _fold_text(titel_de).split(" "):
        if not raw:
            continue
        token = STREET_CANON if raw in {"str", "strasse"} else raw
        if token in STOPWORDS:
            continue
        tokens.append(token)
    return frozenset(tokens)


def names_match(a: str, b: str) -> bool:
    left = name_tokens(a)
    right = name_tokens(b)
    if not left or not right:
        return False
    union = left | right
    return len(left & right) / len(union) >= NAME_JACCARD_MIN


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def grid_cell(lat: float, lon: float) -> tuple[int, int]:
    lat_cell = math.floor(lat * METRES_PER_DEGREE / MATCH_RADIUS_M)
    lon_cell = math.floor(
        lon * METRES_PER_DEGREE * math.cos(math.radians(lat)) / MATCH_RADIUS_M
    )
    return (lat_cell, lon_cell)


def neighbour_cells(cell: tuple[int, int]) -> set[tuple[int, int]]:
    i, j = cell
    return {(i + di, j + dj) for di in (-1, 0, 1) for dj in (-1, 0, 1)}


def _finite_pair(doc: dict) -> tuple[float, float] | None:
    lat, lon = doc.get("lat"), doc.get("lon")
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        if math.isfinite(lat) and math.isfinite(lon):
            return (float(lat), float(lon))
    return None


def place_coords(
    doc: dict,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> tuple[float, float] | None:
    own = _finite_pair(doc)
    if own is not None:
        return own
    tid = doc.get("treffpunkt_id")
    if isinstance(tid, str) and treffpunkte_by_id and tid in treffpunkte_by_id:
        return _finite_pair(treffpunkte_by_id[tid])
    return None


def places_match(
    a: dict,
    b: dict,
    *,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> bool:
    if a.get("entitaet") == "ressource" and b.get("entitaet") == "ressource":
        ta, tb = a.get("treffpunkt_id"), b.get("treffpunkt_id")
        if isinstance(ta, str) and isinstance(tb, str) and ta and tb:
            return ta == tb
    pa = place_coords(a, treffpunkte_by_id)
    pb = place_coords(b, treffpunkte_by_id)
    if pa is None or pb is None:
        return False
    return haversine_m(pa[0], pa[1], pb[0], pb[1]) <= MATCH_RADIUS_M


_DATE_ONLY_START = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _start_has_clock(value: object) -> bool:
    if not isinstance(value, str) or not value:
        return False
    if _DATE_ONLY_START.fullmatch(value):
        return False
    return "T" in value or " " in value.strip()


def _parse_dt(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZURICH)
    return dt.astimezone(ZURICH)


def _parse_rrule(value: object) -> dict[str, str] | None:
    if not isinstance(value, str) or not value.strip():
        return None
    body = value.removeprefix("RRULE:").strip()
    out: dict[str, str] = {}
    for part in body.split(";"):
        if "=" not in part:
            continue
        key, raw = part.split("=", 1)
        out[key.strip().upper()] = raw.strip()
    return out or None


def _byday_set(parsed: dict[str, str]) -> set[str]:
    raw = parsed.get("BYDAY", "")
    return {item.strip().upper() for item in raw.split(",") if item.strip()}


def _rrule_key(parsed: dict[str, str]) -> tuple:
    byday = tuple(sorted(_byday_set(parsed)))
    return (
        parsed.get("FREQ", ""),
        parsed.get("INTERVAL", "1"),
        byday,
        parsed.get("BYHOUR", ""),
        parsed.get("BYMINUTE", ""),
        parsed.get("BYMONTHDAY", ""),
        parsed.get("UNTIL", ""),
        parsed.get("COUNT", ""),
    )


def times_match(a: dict, b: dict) -> bool:
    ra, rb = _parse_rrule(a.get("wiederholung")), _parse_rrule(b.get("wiederholung"))
    sa, sb = _parse_dt(a.get("start")), _parse_dt(b.get("start"))
    ea, eb = _parse_dt(a.get("ende")), _parse_dt(b.get("ende"))
    if ra and rb:
        return _rrule_key(ra) == _rrule_key(rb)
    if ra and sb:
        return _mixed_dated_rrule(
            sb, ra, _parse_dt(a.get("start")), rrule_start_raw=a.get("start")
        )
    if rb and sa:
        return _mixed_dated_rrule(
            sa, rb, _parse_dt(b.get("start")), rrule_start_raw=b.get("start")
        )
    if sa and ea and sb and eb:
        return sa <= eb and sb <= ea
    if sa and sb:
        return sa.date() == sb.date()
    return False


_WEEKDAY_TO_BYDAY = {
    0: "MO",
    1: "TU",
    2: "WE",
    3: "TH",
    4: "FR",
    5: "SA",
    6: "SU",
}


def _mixed_dated_rrule(
    dated: datetime,
    parsed: dict[str, str],
    rrule_start: datetime | None,
    *,
    rrule_start_raw: object,
) -> bool:
    byday = _byday_set(parsed)
    if not byday:
        return False
    if _WEEKDAY_TO_BYDAY[dated.weekday()] not in byday:
        return False
    if rrule_start is None or not _start_has_clock(rrule_start_raw):
        return True
    delta = abs(
        (dated.hour * 3600 + dated.minute * 60 + dated.second)
        - (rrule_start.hour * 3600 + rrule_start.minute * 60 + rrule_start.second)
    )
    return delta <= MIXED_TIME_TOLERANCE_S
