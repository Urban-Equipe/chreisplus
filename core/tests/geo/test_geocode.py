from chreisplus.geo.geocode import GeoLookup, apply_geocode


class FakeGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls: list[str] = []

    def geocode(self, address: str) -> GeoLookup:
        self.calls.append(address)
        return self.lookup


HIT = GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address", label="A")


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
