from chreisplus.register.models import GeoBounds, GeoConfig, Source
from chreisplus.transform.source_geo import (
    drop_records_outside_bounds,
    known_outside_bounds,
)

GEO = GeoConfig(
    required=True,
    drop_outside=True,
    bounds=GeoBounds(
        min_lat=47.30,
        max_lat=47.45,
        min_lon=8.44,
        max_lon=8.63,
    ),
)


def _source(**over) -> Source:
    data = {
        "id": "s",
        "name": "s",
        "organisation": {"name": "s", "website": "https://example.org"},
        "adapter": "rest",
        "url": "file:x.json",
        "frequenz": "taeglich",
        "entitaet": "treffpunkt",
        "external_id_path": "id",
        "mapping": {"lat": "lat", "lon": "lon"},
        "kategorien_mapping": None,
        "defaults": None,
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "geo": GEO,
    }
    data.update(over)
    return Source(**data)


def test_known_outside_bounds_drops_mapped_point():
    src = _source()
    assert known_outside_bounds({"lat": 46.55, "lon": 7.98}, src) is True
    assert known_outside_bounds({"lat": 47.38, "lon": 8.54}, src) is False


def test_known_outside_bounds_keeps_unknown_and_when_flag_off():
    src = _source()
    assert known_outside_bounds({"title": "no geo"}, src) is False
    off = _source(geo=GeoConfig(required=True, bounds=GEO.bounds, drop_outside=False))
    assert known_outside_bounds({"lat": 46.55, "lon": 7.98}, off) is False


def test_drop_records_outside_bounds_keeps_inside_and_unknown():
    src = _source()
    kept = drop_records_outside_bounds(
        [
            {"id": "in", "lat": 47.38, "lon": 8.54},
            {"id": "out", "lat": 46.55, "lon": 7.98},
            {"id": "later"},
        ],
        src,
    )
    assert [row["id"] for row in kept] == ["in", "later"]
