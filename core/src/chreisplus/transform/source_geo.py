from __future__ import annotations

import math

from chreisplus.issues import RecordIssue
from chreisplus.register.models import GeoConfig


def _clear(doc: dict) -> dict:
    out = dict(doc)
    out["lat"] = None
    out["lon"] = None
    return out


def _issue(doc: dict, kind: str, message: str) -> RecordIssue:
    external_id = doc.get("external_id")
    return RecordIssue(
        kind=kind,
        severity="warn",
        external_id=external_id if isinstance(external_id, str) else None,
        fields=("lat", "lon"),
        message=message,
    )


def _coordinate(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        coordinate = float(value)
    except (OverflowError, ValueError):
        return None
    return coordinate if math.isfinite(coordinate) else None


def prepare_source_geo(
    doc: dict,
    config: GeoConfig,
) -> tuple[dict, list[RecordIssue]]:
    lat_value = doc.get("lat")
    lon_value = doc.get("lon")
    if lat_value is None and lon_value is None:
        return (
            _clear(doc),
            [_issue(doc, "geo_missing", "source coordinates are missing")],
        )
    if lat_value is None or lon_value is None:
        return (
            _clear(doc),
            [_issue(doc, "geo_invalid", "source coordinates are incomplete")],
        )

    lat = _coordinate(lat_value)
    lon = _coordinate(lon_value)
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return (
            _clear(doc),
            [_issue(doc, "geo_invalid", "source coordinates are invalid")],
        )

    bounds = config.bounds
    if not (
        bounds.min_lat <= lat <= bounds.max_lat
        and bounds.min_lon <= lon <= bounds.max_lon
    ):
        return (
            _clear(doc),
            [
                _issue(
                    doc,
                    "geo_implausible",
                    "source coordinates are outside configured bounds",
                )
            ],
        )

    out = dict(doc)
    out["lat"] = lat
    out["lon"] = lon
    return out, []
