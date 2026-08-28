from pathlib import Path

from chreisplus.geo.quartier import assign_quartier

POLYGONS = (
    Path(__file__).resolve().parents[2] / "beispiel-stadt" / "geo" / "quartiere.geojson"
)


def test_inside_returns_quartier_and_kreis():
    assert assign_quartier(47.38, 8.54, POLYGONS) == ("Testquartier", 1, False)


def test_boundary_point_assigned_to_quartier():
    assert assign_quartier(47.37, 8.54, POLYGONS) == ("Testquartier", 1, False)


def test_outside_sets_ausserhalb_perimeter():
    assert assign_quartier(0.0, 0.0, POLYGONS) == (None, None, True)


def test_missing_coords_returns_nones():
    assert assign_quartier(None, 8.54, POLYGONS) == (None, None, None)
    assert assign_quartier(47.38, None, POLYGONS) == (None, None, None)
