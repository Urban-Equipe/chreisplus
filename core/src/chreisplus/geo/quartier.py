from __future__ import annotations

import json
from pathlib import Path

from shapely.geometry import Point, shape


def assign_quartier(
    lat: float | None,
    lon: float | None,
    polygons_path: Path,
) -> tuple[str | None, int | None, bool | None]:
    """Return (quartier, kreis, ausserhalb_perimeter) for a WGS84 point."""
    if lat is None or lon is None:
        return (None, None, None)

    with polygons_path.open(encoding="utf-8") as f:
        collection = json.load(f)

    point = Point(lon, lat)
    for feature in collection.get("features", []):
        geom = shape(feature["geometry"])
        if geom.contains(point):
            props = feature.get("properties") or {}
            name = props.get("name")
            kreis = props.get("kreis")
            return (name, kreis, False)

    return (None, None, True)
