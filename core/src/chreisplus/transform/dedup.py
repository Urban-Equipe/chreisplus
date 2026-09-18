from __future__ import annotations

import math
import re
import unicodedata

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
