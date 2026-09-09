from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import read_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.result import AdapterBatch
from chreisplus.issues import RecordIssue
from chreisplus.register.models import Source

_GEOJSON_GEOMETRY_ISSUE = RecordIssue(
    kind="geojson_geometry",
    severity="warn",
    external_id=None,
    fields=("lat", "lon"),
    message="GeoJSON feature has no usable Point geometry",
)


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    return fetch_batch(source, fixtures_dir, http).records


def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> AdapterBatch:
    raw = read_payload(source, fixtures_dir, http)
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise TypeError("GeoJSON payload must be a FeatureCollection object")
    if data.get("type") != "FeatureCollection":
        raise ValueError("GeoJSON payload must be a FeatureCollection object")
    features = data.get("features")
    if not isinstance(features, list):
        raise TypeError("GeoJSON FeatureCollection requires a features list")

    records: list[dict[str, Any]] = []
    issues: list[RecordIssue] = []
    for feature in features:
        if not isinstance(feature, dict):
            raise TypeError("GeoJSON features must be objects")
        properties = feature.get("properties", {})
        if not isinstance(properties, dict):
            raise TypeError("GeoJSON feature properties must be an object")
        lon, lat, geometry_type, geometry_issue = _parse_point_geometry(feature)
        if geometry_issue is not None:
            issues.append(geometry_issue)
        records.append(
            {
                "properties": dict(properties),
                "_geojson": {
                    "feature_id": feature.get("id"),
                    "geometry_type": geometry_type,
                    "lon": lon,
                    "lat": lat,
                },
            }
        )
    return AdapterBatch(records=records, issues=issues)


def _parse_point_geometry(
    feature: dict[str, Any],
) -> tuple[float | None, float | None, str | None, RecordIssue | None]:
    geometry = feature.get("geometry")
    if not isinstance(geometry, dict):
        return None, None, None, _geometry_issue(feature)
    geometry_type = geometry.get("type")
    if geometry_type != "Point":
        return None, None, geometry_type, _geometry_issue(feature)
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list) or len(coordinates) != 2:
        return None, None, geometry_type, _geometry_issue(feature)
    lon_raw, lat_raw = coordinates[0], coordinates[1]
    if isinstance(lon_raw, bool) or isinstance(lat_raw, bool):
        return None, None, geometry_type, _geometry_issue(feature)
    if not isinstance(lon_raw, (int, float)) or not isinstance(lat_raw, (int, float)):
        return None, None, geometry_type, _geometry_issue(feature)
    lon = float(lon_raw)
    lat = float(lat_raw)
    if not math.isfinite(lon) or not math.isfinite(lat):
        return None, None, geometry_type, _geometry_issue(feature)
    return lon, lat, geometry_type, None


def _geometry_issue(feature: dict[str, Any]) -> RecordIssue:
    feature_id = feature.get("id")
    return RecordIssue(
        kind=_GEOJSON_GEOMETRY_ISSUE.kind,
        severity=_GEOJSON_GEOMETRY_ISSUE.severity,
        external_id=str(feature_id) if feature_id is not None else None,
        fields=_GEOJSON_GEOMETRY_ISSUE.fields,
        message=_GEOJSON_GEOMETRY_ISSUE.message,
    )
