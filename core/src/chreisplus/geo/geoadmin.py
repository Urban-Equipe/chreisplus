from __future__ import annotations

import json
import math
from collections.abc import Callable
from urllib.parse import urlencode

from pyproj import Transformer

from chreisplus.adapters.http import HttpConfig, get
from chreisplus.geo.geocode import (
    ALLOWED_ORIGINS,
    LV95_EAST_MAX,
    LV95_EAST_MIN,
    LV95_NORTH_MAX,
    LV95_NORTH_MIN,
    SWISS_MAX_LAT,
    SWISS_MAX_LON,
    SWISS_MIN_LAT,
    SWISS_MIN_LON,
    GeoLookup,
    collapse_whitespace,
)

SEARCH_URL = "https://api3.geo.admin.ch/rest/services/api/SearchServer"
_LV95_TO_WGS84 = Transformer.from_crs("EPSG:2056", "EPSG:4326", always_xy=True)


class GeoAdminGeocoder:
    def __init__(
        self,
        fetch: Callable[[str], bytes] | None = None,
        http: HttpConfig | None = None,
    ) -> None:
        self._fetch = fetch
        self._http = http

    def geocode(self, address: str) -> GeoLookup:
        text = collapse_whitespace(address)
        query = urlencode(
            {
                "searchText": text,
                "type": "locations",
                "origins": "address,gazetteer,swissnames",
                "sr": "4326",
                "limit": "5",
            }
        )
        url = f"{SEARCH_URL}?{query}"
        try:
            raw = (self._fetch or (lambda u: get(u, self._http)))(url)
            payload = json.loads(raw.decode("utf-8"))
            if not isinstance(payload, dict):
                return GeoLookup(
                    kind="error", message="geocoder payload is not an object"
                )
            return parse_search_payload(payload)
        except Exception as exc:  # noqa: BLE001
            return GeoLookup(kind="error", message=str(exc))


def parse_search_payload(payload: dict) -> GeoLookup:
    results = payload.get("results")
    if not isinstance(results, list):
        return GeoLookup(kind="error", message="geocoder payload is missing results")
    allowed: list[dict] = []
    for row in results:
        if not isinstance(row, dict):
            continue
        attrs = row.get("attrs")
        if not isinstance(attrs, dict):
            continue
        origin = attrs.get("origin")
        if origin is not None and not isinstance(origin, str):
            return GeoLookup(
                kind="error", message="geocoder result origin is not a string"
            )
        if isinstance(origin, str) and origin in ALLOWED_ORIGINS:
            allowed.append(attrs)
    if not allowed:
        return GeoLookup(kind="miss", message="no geocoder result")
    if len(allowed) > 1:
        return GeoLookup(kind="ambiguous", message="multiple geocoder results")
    attrs = allowed[0]
    pair = coordinates_from_attrs(attrs)
    origin = attrs.get("origin")
    label = attrs.get("label")
    if pair is None:
        return GeoLookup(
            kind="implausible",
            origin=origin if isinstance(origin, str) else None,
            label=label if isinstance(label, str) else None,
            message="geocoder coordinates are implausible",
        )
    lat, lon = pair
    return GeoLookup(
        kind="hit",
        lat=lat,
        lon=lon,
        origin=origin if isinstance(origin, str) else None,
        label=label if isinstance(label, str) else None,
    )


def coordinates_from_attrs(attrs: dict) -> tuple[float, float] | None:
    lat = _number(attrs.get("lat"))
    lon = _number(attrs.get("lon"))
    if _is_wgs84(lat, lon):
        return _in_switzerland(lat, lon)
    x = _number(attrs.get("x"))
    y = _number(attrs.get("y"))
    converted = _from_lv95(lat, lon, x, y)
    if converted is not None:
        return _in_switzerland(*converted)
    return _from_swiss_wgs84(x, y)


def _from_lv95(*values: float | None) -> tuple[float, float] | None:
    numbers = [value for value in values if value is not None]
    east = [value for value in numbers if LV95_EAST_MIN <= value <= LV95_EAST_MAX]
    north = [value for value in numbers if LV95_NORTH_MIN <= value <= LV95_NORTH_MAX]
    if len(east) == 1 and len(north) == 1:
        lon, lat = _LV95_TO_WGS84.transform(east[0], north[0])
        if _is_wgs84(lat, lon):
            return lat, lon
    return None


def _from_swiss_wgs84(
    first: float | None, second: float | None
) -> tuple[float, float] | None:
    if first is None or second is None or not _is_wgs84(first, second):
        return None
    pairs: list[tuple[float, float]] = []
    if (
        SWISS_MIN_LAT <= first <= SWISS_MAX_LAT
        and SWISS_MIN_LON <= second <= SWISS_MAX_LON
    ):
        pairs.append((first, second))
    if (
        SWISS_MIN_LAT <= second <= SWISS_MAX_LAT
        and SWISS_MIN_LON <= first <= SWISS_MAX_LON
    ):
        pairs.append((second, first))
    if len(pairs) == 1:
        return pairs[0]
    return None


def _in_switzerland(lat: float, lon: float) -> tuple[float, float] | None:
    if (
        SWISS_MIN_LAT <= lat <= SWISS_MAX_LAT
        and SWISS_MIN_LON <= lon <= SWISS_MAX_LON
    ):
        return lat, lon
    return None


def _is_wgs84(lat: float | None, lon: float | None) -> bool:
    return (
        lat is not None
        and lon is not None
        and -90 <= lat <= 90
        and -180 <= lon <= 180
    )


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        number = float(value)
    except (OverflowError, ValueError):
        return None
    return number if math.isfinite(number) else None
