from pathlib import Path

from chreisplus.geo.quartier import assign_quartier, point_inside_quartier

POLYGONS = (
    Path(__file__).resolve().parents[2] / "beispiel-stadt" / "geo" / "quartiere.geojson"
)
ZURICH = (
    Path(__file__).resolve().parents[3]
    / "instance-zuerich"
    / "geo"
    / "quartiere.geojson"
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


def test_zuerich_hauptbahnhof_is_city_kreis_1():
    assert assign_quartier(47.3782, 8.5403, ZURICH) == ("City", 1, False)


def test_zuerich_kunsthalle_is_escher_wyss_kreis_5():
    assert assign_quartier(47.3894, 8.5205, ZURICH) == ("Escher Wyss", 5, False)


def test_one_neighbourhood_among_candidates_keeps_that_point():
    assert point_inside_quartier([(47.38, 8.54), (0.0, 0.0)], POLYGONS) == (
        47.38,
        8.54,
    )


def test_two_neighbourhoods_are_not_a_point():
    assert (
        point_inside_quartier(
            [(47.3782, 8.5403), (47.3894, 8.5205)],
            ZURICH,
        )
        is None
    )
