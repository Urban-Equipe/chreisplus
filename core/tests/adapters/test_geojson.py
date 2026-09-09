from __future__ import annotations

import json
from pathlib import Path

import pytest

from chreisplus.adapters.geojson import fetch_batch
from chreisplus.register.models import Source


def source(url: str = "file:places.geojson") -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": "City"},
        adapter="geojson",
        url=url,
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.id",
        mapping={"titel": "properties.name"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="cc0",
        aktiv=True,
    )


def _write(tmp_path: Path, payload: object) -> None:
    (tmp_path / "places.geojson").write_text(json.dumps(payload), encoding="utf-8")


def test_normalizes_point_feature(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "places.1",
                "properties": {"id": "p1", "name": "Park"},
                "geometry": {"type": "Point", "coordinates": [8.52, 47.37]},
            }
        ],
    }
    _write(tmp_path, payload)
    batch = fetch_batch(source(), tmp_path)
    assert batch.records == [
        {
            "properties": {"id": "p1", "name": "Park"},
            "_geojson": {
                "feature_id": "places.1",
                "geometry_type": "Point",
                "lon": 8.52,
                "lat": 47.37,
            },
        }
    ]
    assert batch.issues == []


def test_keeps_non_point_as_record_issue(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "places.2",
                "properties": {"id": "p2", "name": "Area"},
                "geometry": {"type": "Polygon", "coordinates": []},
            }
        ],
    }
    _write(tmp_path, payload)
    batch = fetch_batch(source(), tmp_path)
    assert batch.records[0]["_geojson"]["lat"] is None
    assert batch.records[0]["_geojson"]["lon"] is None
    assert batch.issues[0].kind == "geojson_geometry"


def test_rejects_three_dimensional_point_coordinates(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "places.3d",
                "properties": {"id": "p3d"},
                "geometry": {"type": "Point", "coordinates": [8.52, 47.37, 500]},
            }
        ],
    }
    _write(tmp_path, payload)
    batch = fetch_batch(source(), tmp_path)
    assert batch.records[0]["_geojson"]["lon"] is None
    assert batch.records[0]["_geojson"]["lat"] is None
    assert len(batch.issues) == 1
    assert batch.issues[0].kind == "geojson_geometry"


def test_rejects_boolean_point_coordinates(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "places.3",
                "properties": {"id": "p3"},
                "geometry": {"type": "Point", "coordinates": [True, False]},
            }
        ],
    }
    _write(tmp_path, payload)
    batch = fetch_batch(source(), tmp_path)
    assert batch.records[0]["_geojson"]["lon"] is None
    assert batch.records[0]["_geojson"]["lat"] is None
    assert batch.issues[0].kind == "geojson_geometry"


def test_missing_properties_defaults_to_empty_dict(tmp_path: Path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": "places.4",
                "geometry": {"type": "Point", "coordinates": [8.0, 47.0]},
            }
        ],
    }
    _write(tmp_path, payload)
    batch = fetch_batch(source(), tmp_path)
    assert batch.records[0]["properties"] == {}


@pytest.mark.parametrize(
    ("raw", "exc_type", "match"),
    [
        ("not json", json.JSONDecodeError, None),
        ("[]", TypeError, "FeatureCollection"),
        ('{"type":"Feature"}', ValueError, "FeatureCollection"),
        ('{"type":"FeatureCollection"}', TypeError, "features"),
        ('{"type":"FeatureCollection","features":"x"}', TypeError, "features"),
        ('{"type":"FeatureCollection","features":["x"]}', TypeError, "feature"),
        (
            '{"type":"FeatureCollection","features":[{"type":"Feature","properties":"x"}]}',
            TypeError,
            "properties",
        ),
    ],
)
def test_rejects_invalid_collection(
    tmp_path: Path, raw: str, exc_type: type[Exception], match: str | None
):
    (tmp_path / "places.geojson").write_text(raw, encoding="utf-8")
    with pytest.raises(exc_type, match=match):
        fetch_batch(source(), tmp_path)
