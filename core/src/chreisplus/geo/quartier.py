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
        if geom.covers(point):
            props = feature.get("properties") or {}
            name = props.get("name")
            kreis = props.get("kreis")
            return (name, kreis, False)

    return (None, None, True)


def point_inside_quartier(
    points: tuple[tuple[float, float], ...] | list[tuple[float, float]],
    polygons_path: Path,
) -> tuple[float, float] | None:
    """A point whose polygon is the only neighbourhood among the candidates.

    Points outside every polygon are ignored. Several neighbourhoods → None.
    """
    chosen: tuple[float, float] | None = None
    name: str | None = None
    for lat, lon in points:
        quartier, _kreis, outside = assign_quartier(lat, lon, polygons_path)
        if outside is not False or not isinstance(quartier, str) or not quartier:
            continue
        if name is None:
            name = quartier
            chosen = (lat, lon)
        elif quartier != name:
            return None
    return chosen
