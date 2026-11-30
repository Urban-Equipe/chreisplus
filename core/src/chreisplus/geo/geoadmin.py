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
    address_label_matches,
    house_number_distance,
    label_street_in_text,
    parse_address,
)

SEARCH_URL = "https://api3.geo.admin.ch/rest/services/api/SearchServer"
# How far a cited house number may be from the one found on the same street.
NEAR_HOUSE_NUMBER = 10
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
        query = parse_address(address)
        lookup = GeoLookup(kind="miss", message="no geocoder result")
        payloads: list[tuple[dict, str | None]] = []
        for text, number in query.searches():
            payload = self._search(text)
            if isinstance(payload, GeoLookup):
                return payload
            lookup = parse_search_payload(
                payload,
                street=query.street,
                number=number,
                postal=query.postal,
                text=text,
            )
            if lookup.kind != "miss":
                return lookup
            payloads.append((payload, number))
        if query.street:
            for payload, number in payloads:
                if number is None:
                    continue
                near = nearest_house_number(payload, query.street, number, query.postal)
                if near is not None:
                    return near
        return lookup

    def _search(self, text: str) -> dict | GeoLookup:
        params = urlencode(
            {
                "searchText": text,
                "type": "locations",
                "origins": "address,gazetteer",
                "sr": "4326",
                "limit": "5",
            }
        )
        url = f"{SEARCH_URL}?{params}"
        try:
            raw = (self._fetch or (lambda u: get(u, self._http)))(url)
            payload = json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            return GeoLookup(kind="error", message=str(exc))
        if not isinstance(payload, dict):
            return GeoLookup(kind="error", message="geocoder payload is not an object")
        return payload


def parse_search_payload(
    payload: dict,
    street: str | None = None,
    number: str | None = None,
    postal: str | None = None,
    text: str | None = None,
) -> GeoLookup:
    """Classify a SearchServer payload.

    The search is fuzzy: "Saal 2, 8001 Zürich" returns other streets with a
    number 2, and "Höhenring 56" also returns "Höhenring 56a". With
    ``street`` and ``number`` (the query named a house address), only
    address results for exactly that street and house number count. With
    only the searched ``text`` (a venue or a street without number), a
    payload made up only of addresses on streets the text never names is
    a miss.
    """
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
        if not isinstance(origin, str) or origin not in ALLOWED_ORIGINS:
            continue
        allowed.append(attrs)
    if street and number and allowed:
        # The street as written first; a one-letter typo only when no
        # result carries that exact name.
        allowed = _matching_addresses(allowed, street, number, None) or (
            _matching_addresses(allowed, street, number, postal) if postal else []
        )
        if not allowed:
            return GeoLookup(
                kind="miss", message=f"no geocoder result for {street} {number}"
            )
    elif (
        text
        and allowed
        and all(
            attrs.get("origin") == "address"
            and not (
                isinstance(attrs.get("label"), str)
                and label_street_in_text(attrs["label"], text)
            )
            for attrs in allowed
        )
    ):
        # Only addresses on streets the text never names ("tbd.", "Saal 2,
        # GZ Wipkingen, 8001 Zürich"): a guess, not a place.
        return GeoLookup(kind="miss", message="no geocoder result for the place")
    if not allowed:
        return GeoLookup(kind="miss", message="no geocoder result")
    if len(allowed) > 1:
        points = tuple(
            pair
            for attrs in allowed
            if (pair := coordinates_from_attrs(attrs)) is not None
        )
        return GeoLookup(
            kind="ambiguous",
            message="multiple geocoder results",
            points=points,
        )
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


def _matching_addresses(
    rows: list[dict], street: str, number: str, postal: str | None
) -> list[dict]:
    return [
        attrs
        for attrs in rows
        if attrs.get("origin") == "address"
        and isinstance(attrs.get("label"), str)
        and address_label_matches(attrs["label"], street, number, postal)
    ]


def nearest_house_number(
    payload: dict,
    street: str,
    number: str,
    postal: str | None = None,
    max_distance: int = NEAR_HOUSE_NUMBER,
) -> GeoLookup | None:
    """Closest house number on the queried street when the exact one is missing.

    Sources cite numbers the register does not have ("Augustinergasse 1",
    "Letzistrasse 2"); a neighbour a few numbers away lies on the same
    stretch of street. Other streets never count.
    """
    results = payload.get("results")
    if not isinstance(results, list):
        return None
    best: tuple[int, float, float, str] | None = None
    for row in results:
        attrs = row.get("attrs") if isinstance(row, dict) else None
        if not isinstance(attrs, dict) or attrs.get("origin") != "address":
            continue
        label = attrs.get("label")
        if not isinstance(label, str):
            continue
        distance = house_number_distance(label, street, number, postal)
        pair = coordinates_from_attrs(attrs)
        if distance is None or distance > max_distance or pair is None:
            continue
        if best is None or distance < best[0]:
            best = (distance, pair[0], pair[1], label)
    if best is None:
        return None
    distance, lat, lon, label = best
    return GeoLookup(
        kind="hit",
        lat=lat,
        lon=lon,
        origin="address",
        label=label,
        message=f"nearest house number to {street} {number}",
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
    if SWISS_MIN_LAT <= lat <= SWISS_MAX_LAT and SWISS_MIN_LON <= lon <= SWISS_MAX_LON:
        return lat, lon
    return None


def _is_wgs84(lat: float | None, lon: float | None) -> bool:
    return (
        lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180
    )


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        number = float(value)
    except (OverflowError, ValueError):
        return None
    return number if math.isfinite(number) else None
