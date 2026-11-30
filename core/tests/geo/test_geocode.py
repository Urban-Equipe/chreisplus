import pytest

from chreisplus.geo.geocode import GeoLookup, apply_geocode, geocode_search_text


class FakeGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls: list[str] = []

    def geocode(self, address: str) -> GeoLookup:
        self.calls.append(address)
        return self.lookup


HIT = GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address", label="A")


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("  Obmannamtsgasse   15,  8001 Zürich ", "Obmannamtsgasse 15, 8001 Zürich"),
        (
            "Kirche St. Jakob - Kirchenschiff, Stauffacherstrasse 34, 8004 Zürich",
            "Stauffacherstrasse 34, 8004 Zürich",
        ),
        (
            "Debattierhaus Karl der Grosse, Kirchgasse 14, 8001 Zürich",
            "Kirchgasse 14, 8001 Zürich",
        ),
        (
            "Spielbaracke Kanzlei, Spielbaracke Kanzleiareal Langstrasse 34 8004 Zürich",
            "Langstrasse 34, 8004 Zürich",
        ),
        (
            "Eingang gegenüber dem Rest vom alten Güterbahnhof, Galotti Musikwerkstatt, Hohlstrasse 290, 8004 Zürich",
            "Hohlstrasse 290, 8004 Zürich",
        ),
        (
            "Foyer Kirchgemeindehaus Johanneskirche, Limmatstrasse 114, Zürich, 8005",
            "Limmatstrasse 114, 8005 Zürich",
        ),
        (
            "Johanneskirche Kirchgemeindehaus – Hans Bader-Saal, Limmatstrasse 112, Zürich, 8005, Switzerland",
            "Limmatstrasse 112, 8005 Zürich",
        ),
        (
            "Quartierzentrum Schütze, Heinrichstrasse 238, Zürich, Zürich, 8005, Switzerland",
            "Heinrichstrasse 238, 8005 Zürich",
        ),
        (
            "Treffpunkt: Wilder Mann, Freiestrasse 221, 8032 Zürich",
            "Freiestrasse 221, 8032 Zürich",
        ),
        ("Riedenhaldenstrasse 11, 8046 Züric", "Riedenhaldenstrasse 11, 8046 Züric"),
        ("Quartiertreff Hirslanden", "Quartiertreff Hirslanden"),
        ("Hertensteinstrasse 20", "Hertensteinstrasse 20"),
        ("Auf der Mauer 5, 8001 Zürich", "Auf der Mauer 5, 8001 Zürich"),
        ("Alte Landstrasse 12 8001 Zürich", "Alte Landstrasse 12, 8001 Zürich"),
        ("Rue de la Gare 4 1205 Genève", "Rue de la Gare 4, 1205 Genève"),
        (
            "Jugendhaus, Obere Zäune 17, 8001 Zürich",
            "Obere Zäune 17, 8001 Zürich",
        ),
        (
            "Gemeindehaus An der Langstrasse 3 8001 Zürich",
            "An der Langstrasse 3, 8001 Zürich",
        ),
        (
            "GZ Wipkingen Hönggerstrasse 88, 8037 Zürich",
            "Hönggerstrasse 88, 8037 Zürich",
        ),
        (
            "Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich",
            "Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich",
        ),
        (
            "Halle 3, Schulhaus Letzi, 8046 Zürich",
            "Halle 3, Schulhaus Letzi, 8046 Zürich",
        ),
        ("Letzistrasse 2, CH-8006 Zürich", "Letzistrasse 2, 8006 Zürich"),
    ],
)
def test_geocode_search_text_keeps_street_and_postal_code(address, expected):
    assert geocode_search_text(address) == expected


def test_geocode_search_text_caps_word_count_when_no_street():
    address = "eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf"
    assert (
        geocode_search_text(address)
        == "drei vier fünf sechs sieben acht neun zehn elf zwölf"
    )
    assert len(geocode_search_text(address).split(" ")) == 10


def test_skips_without_geocoder():
    doc = {"adresse": "Teststrasse 1", "lat": None, "lon": None}
    out, issues, lookup = apply_geocode(doc, "treffpunkt", None)
    assert out is doc
    assert issues == []
    assert lookup is None


def test_skips_ressource():
    fake = FakeGeocoder(HIT)
    doc = {"adresse": "Teststrasse 1", "lat": None, "lon": None}
    out, issues, lookup = apply_geocode(doc, "ressource", fake)
    assert lookup is None
    assert issues == []
    assert out["lat"] is None
    assert fake.calls == []


def test_geocodes_organisation():
    fake = FakeGeocoder(HIT)
    doc = {
        "adresse": "Langmauerstrasse 7, 8006 Zürich",
        "lat": None,
        "lon": None,
        "external_id": "qh6:qh6",
    }
    out, issues, lookup = apply_geocode(doc, "organisation", fake)
    assert fake.calls == ["Langmauerstrasse 7, 8006 Zürich"]
    assert lookup == HIT
    assert issues == []
    assert out["lat"] == 47.38
    assert out["lon"] == 8.54


def test_skips_empty_or_non_string_adresse():
    fake = FakeGeocoder(HIT)
    for adresse in (None, "", "  ", 12):
        doc = {"adresse": adresse, "lat": None, "lon": None}
        _, issues, lookup = apply_geocode(doc, "aktivitaet", fake)
        assert lookup is None
        assert issues == []
    assert fake.calls == []


def test_skips_when_either_coordinate_is_present():
    fake = FakeGeocoder(HIT)
    apply_geocode({"adresse": "A", "lat": 47.38, "lon": None}, "treffpunkt", fake)
    apply_geocode({"adresse": "A", "lat": None, "lon": 8.54}, "treffpunkt", fake)
    apply_geocode({"adresse": "A", "lat": 47.38, "lon": 8.54}, "treffpunkt", fake)
    assert fake.calls == []


def test_hit_copies_coordinates():
    fake = FakeGeocoder(HIT)
    doc = {
        "adresse": "Teststrasse 1",
        "lat": None,
        "lon": None,
        "external_id": "orte:a",
    }
    out, issues, lookup = apply_geocode(doc, "treffpunkt", fake)
    assert fake.calls == ["Teststrasse 1"]
    assert lookup == HIT
    assert issues == []
    assert out["lat"] == 47.38
    assert out["lon"] == 8.54
    assert out is not doc


def test_non_hit_emits_issue_and_leaves_geo_null():
    fake = FakeGeocoder(GeoLookup(kind="miss", message="no geocoder result"))
    doc = {"adresse": "Online", "lat": None, "lon": None, "external_id": "orte:a"}
    out, issues, lookup = apply_geocode(doc, "aktivitaet", fake)
    assert lookup is not None and lookup.kind == "miss"
    assert out["lat"] is None
    assert out["lon"] is None
    assert len(issues) == 1
    assert issues[0].kind == "geocode_miss"
    assert issues[0].severity == "warn"
    assert issues[0].external_id == "orte:a"
    assert issues[0].fields == ("lat", "lon")
    assert issues[0].message == "no geocoder result"
