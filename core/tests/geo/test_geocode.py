import pytest

from chreisplus.geo.geocode import (
    GeoLookup,
    address_label_matches,
    address_or_none,
    apply_geocode,
    clean_address,
    geocode_search_text,
    house_number_distance,
    label_street_in_text,
    normalize_address_key,
    parse_address,
)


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


def test_geocodes_ressource_with_address():
    fake = FakeGeocoder(HIT)
    doc = {"adresse": "Teststrasse 1", "lat": None, "lon": None}
    out, issues, lookup = apply_geocode(doc, "ressource", fake)
    assert lookup is not None
    assert issues == []
    assert out["lat"] == HIT.lat
    assert fake.calls == ["Teststrasse 1"]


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


# Zurich has many streets without "-strasse"/"-weg"/"-gasse"; they are found
# as "<name> <house number>" like any other street.
@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("Neumarkt 4 8001 Zürich", "Neumarkt 4, 8001 Zürich"),
        ("Parkring 4, 8002 Zürich", "Parkring 4, 8002 Zürich"),
        ("Wolfswinkel 9, 8046 Zürich", "Wolfswinkel 9, 8046 Zürich"),
        ("Höhenring 56 8052 Zürich", "Höhenring 56, 8052 Zürich"),
        ("Sackzelg 27, 8047 Zürich", "Sackzelg 27, 8047 Zürich"),
        ("Haus zum Rech, Neumarkt 4, 8001 Zürich", "Neumarkt 4, 8001 Zürich"),
        (
            "Gesundheitszentrum für das Alter Wolfswinkel, Wolfswinkel 9, 8046 Zürich",
            "Wolfswinkel 9, 8046 Zürich",
        ),
        (
            "Schulamt Kursraum 426, Parkring 4, 8002 Zürich",
            "Parkring 4, 8002 Zürich",
        ),
        (
            "Markuskirche (Reformierte Kirche Seebach), Kirchgemeindesaal, Höhenring 56, 8052 Zürich",
            "Höhenring 56, 8052 Zürich",
        ),
        (
            "Stadtgärtnerei - Zentrum für Pflanzen und Bildung, Sackzelg 27, 8047 Zürich",
            "Sackzelg 27, 8047 Zürich",
        ),
        ("Markuskirche, Kirchgemeindesaal, Höhenring 56", "Höhenring 56"),
        ("Stadtgärtnerei Sackzelg 27 8047 Zürich", "Sackzelg 27, 8047 Zürich"),
        ("Schulhaus Ey In der Ey 20", "In der Ey 20"),
        ("Zentralwäscherei, Neue Hard 12, 8005 Zürich", "Neue Hard 12, 8005 Zürich"),
    ],
)
def test_street_without_designator_is_searched_as_given(address, expected):
    query = parse_address(address)
    assert query.text == expected
    assert query.street is not None


@pytest.mark.parametrize(
    "address",
    [
        "Kirchenturm Guthirt",
        "GZ Höngg",
        "GZ Höngg 2",
        "Ort: Kirchenturm Guthirt",
        "Kirchenturm Guthirt 1, 8037 Zürich",
        "Kursraum 426, 8002 Zürich",
        "Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich",
        "Kirchgemeindesaal 2, 8052 Zürich",
        "Kreis 5, 8005 Zürich",
        "Gleis 7, Hauptbahnhof",
        "Raumlichkeiten KK6 (Kirchenkreis 6)",
        "8050 Zürich",
    ],
)
def test_venue_or_room_with_number_is_not_a_street(address):
    query = parse_address(address)
    assert query.street is None
    assert query.number is None
    assert query.searches() == ((query.text, None),)


@pytest.mark.parametrize(
    ("address", "expected", "numbers"),
    [
        (
            "Leonhardstrasse 16-18, 8001 Zürich",
            "Leonhardstrasse 16, 8001 Zürich",
            ["16", "18"],
        ),
        ("Bahnhofstrasse 16–18", "Bahnhofstrasse 16", ["16", "18"]),
        (
            "Bahnhofstrasse 16 – 18, 8001 Zürich",
            "Bahnhofstrasse 16, 8001 Zürich",
            ["16", "18"],
        ),
        (
            "Glaubtenstrasse 27/29, 8046 Zürich",
            "Glaubtenstrasse 27, 8046 Zürich",
            ["27", "29"],
        ),
        (
            "Limmatstrasse 268 & 270, 8005 Zürich",
            "Limmatstrasse 268, 8005 Zürich",
            ["268", "270"],
        ),
        (
            "Viaduktstrasse 93-95 8005 Zürich",
            "Viaduktstrasse 93, 8005 Zürich",
            ["93", "95"],
        ),
        ("Hauptstrasse 5a-7b", "Hauptstrasse 5a", ["5a", "7b"]),
    ],
)
def test_house_number_range_searches_first_then_last_number(address, expected, numbers):
    query = parse_address(address)
    assert query.text == expected
    searched = [number for _, number in query.searches()]
    assert searched[0] == numbers[0]
    assert searched[-1] == numbers[-1]
    assert query.searches()[-1][0].startswith(f"{query.street} {numbers[-1]}")


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        ("Altstetterstrasse 1 8048 Zürich", "Altstetterstrasse 1, 8048 Zürich"),
        (
            "Ortsmuseum Albisrieden Triemlistrasse 2 (Ecke Triemlistrasse/Albisriederstrasse) 8047 Zürich",
            "Triemlistrasse 2, 8047 Zürich",
        ),
        (
            "Albis Beck Café Fellenberg Fellenbergstrasse 276 8047 Zürich",
            "Fellenbergstrasse 276, 8047 Zürich",
        ),
        (
            "Hertensteinstrasse 20 (aktuell Container Provisorium vis à vis) 8052 Zürich",
            "Hertensteinstrasse 20, 8052 Zürich",
        ),
        ("Hertensteinstrasse 20 im Provisorium", "Hertensteinstrasse 20"),
        ("Bücherraum f, Jungstrasse 9", "Jungstrasse 9"),
        ("Einfang-/Wehntalerstrasse 447, 8046", "Wehntalerstrasse 447, 8046"),
        (
            "Kanonengasse 18, im Innenhof des alten Zeughaus, 8004",
            "Kanonengasse 18, 8004",
        ),
        (
            "Citykirche St. Jakob, Stauffacherstrasse 34,  Zürich",
            "Stauffacherstrasse 34, Zürich",
        ),
    ],
)
def test_postal_code_and_town_are_split_without_commas(address, expected):
    assert geocode_search_text(address) == expected


def test_unofficial_locality_falls_back_to_postal_code_or_bare_street():
    assert parse_address(
        "Wiese beim Waidhof, Schwandenholzstrasse 157, 8046 Seebach"
    ).searches() == (
        ("Schwandenholzstrasse 157, 8046 Seebach", "157"),
        ("Schwandenholzstrasse 157, 8046", "157"),
    )
    assert parse_address("Labör, Affolternstrasse 76, Örlike").searches() == (
        ("Affolternstrasse 76, Örlike", "76"),
        ("Affolternstrasse 76", "76"),
    )


@pytest.mark.parametrize(
    ("address", "expected"),
    [
        (
            "Schmiede Wiedikon, Glühweinhüttli, Schmiede Wiedikon, 8003 Zürich, Schweiz",
            "Schmiede Wiedikon, Glühweinhüttli, 8003 Zürich, Schweiz",
        ),
        (
            "Altes Krematorium, Altes Krematorium, 8003 Zürich",
            "Altes Krematorium, 8003 Zürich",
        ),
        (
            "Bäckeranlage, bäckeranlage, Hohlstrasse 67, 8004 Zürich",
            "Bäckeranlage, Hohlstrasse 67, 8004 Zürich",
        ),
        (
            "Spielbaracke Kanzlei, Spielbaracke Kanzleiareal\nLangstrasse 34\n8004 Zürich",
            "Spielbaracke Kanzlei, Spielbaracke Kanzleiareal, Langstrasse 34, 8004 Zürich",
        ),
        ("Kanzleistrasse  56,\r\n 8004   Zürich ", "Kanzleistrasse 56, 8004 Zürich"),
        (
            "Kanzlei Club, Kanzleistrasse\t56, 8004 Zürich",
            "Kanzlei Club, Kanzleistrasse 56, 8004 Zürich",
        ),
        ("Ort: Kirchenturm Guthirt", "Kirchenturm Guthirt"),
        ("Ort: Röschibachplatz", "Röschibachplatz"),
        ("Adresse: Neumarkt 4, 8001 Zürich", "Neumarkt 4, 8001 Zürich"),
        ("Treffpunkt:Wilder Mann, Freiestrasse 221", "Wilder Mann, Freiestrasse 221"),
        # Several labels carry meaning and stay.
        (
            "Start: GZ Hottingen, Ende: Klus Park",
            "Start: GZ Hottingen, Ende: Klus Park",
        ),
        ("https://example.org/ort", "https://example.org/ort"),
        (
            "Saal 2, Gemeinschaftszentrum Wipkingen",
            "Saal 2, Gemeinschaftszentrum Wipkingen",
        ),
        (" , , ", ""),
    ],
)
def test_clean_address(address, expected):
    assert clean_address(address) == expected


def test_dirty_address_is_cleaned_before_search():
    assert (
        geocode_search_text(
            "Schmiede Wiedikon, Glühweinhüttli, Schmiede Wiedikon, 8003 Zürich, Schweiz"
        )
        == "Schmiede Wiedikon, Glühweinhüttli, 8003 Zürich"
    )
    assert geocode_search_text("Ort: Röschibachplatz") == "Röschibachplatz"
    assert geocode_search_text("Kanzleistrasse  56,\n8004 Zürich") == (
        "Kanzleistrasse 56, 8004 Zürich"
    )


def test_normalize_address_key_ignores_dirt():
    assert normalize_address_key("Kanzleistrasse  56,\n8004 Zürich") == (
        normalize_address_key("kanzleistrasse 56, 8004 zürich")
    )
    assert normalize_address_key("Ort: Röschibachplatz") == "röschibachplatz"


@pytest.mark.parametrize(
    ("label", "street", "number", "postal", "expected"),
    [
        ("Neumarkt 4 <b>8001 Zürich</b>", "Neumarkt", "4", None, True),
        ("Neumarkt 4 8001 Zürich", "Neumarkt", "4", "8001", True),
        ("Neumarktplatz 4 <b>5200 Brugg AG</b>", "Neumarkt", "4", None, False),
        ("Neumarkt 40 <b>8001 Zürich</b>", "Neumarkt", "4", None, False),
        ("Höhenring 56a <b>8052 Zürich</b>", "Höhenring", "56", None, False),
        ("Höhenring 56a <b>8052 Zürich</b>", "Höhenring", "56A", None, True),
        (
            "Orion-Strasse 6 <b>8152 Glattpark (Opfikon)</b>",
            "Orionstrasse",
            "6",
            None,
            True,
        ),
        (
            "Orion-Strasse 6.3 <b>8152 Glattpark (Opfikon)</b>",
            "Orion-Strasse",
            "6",
            None,
            False,
        ),
        ("St. Annagasse 16 <b>8001 Zürich</b>", "Sankt Annagasse", "16", None, True),
        (
            "Rue du Marché-Neuf / Neumarktstrasse 4 <b>2502 Biel/Bienne</b>",
            "Neumarktstrasse",
            "4",
            None,
            True,
        ),
        (
            "Rue du Marché-Neuf / Neumarktstrasse 4 <b>2502 Biel/Bienne</b>",
            "Rue du Marché-Neuf",
            "4",
            None,
            True,
        ),
        ("Obmannamtsgasse 2 <b>8001 Zürich</b>", "Saal", "2", "8001", False),
        # One typo is forgiven inside the queried postal code only.
        (
            "Schaffhauserstrasse 463 <b>8052 Zürich</b>",
            "Schaffauserstrasse",
            "463",
            "8052",
            True,
        ),
        (
            "Schaffhauserstrasse 463 <b>8052 Zürich</b>",
            "Schaffauserstrasse",
            "463",
            None,
            False,
        ),
        (
            "Schaffhauserstrasse 463 <b>8052 Zürich</b>",
            "Schaffauserstrasse",
            "463",
            "8050",
            False,
        ),
        ("Burgstrasse 5 <b>8008 Zürich</b>", "Bergstrasse", "5", "8008", True),
        ("Burgweg 5 <b>8008 Zürich</b>", "Bergweg", "5", "8008", False),
    ],
)
def test_address_label_matches(label, street, number, postal, expected):
    assert address_label_matches(label, street, number, postal) is expected


def test_house_number_distance_only_on_the_same_street():
    assert (
        house_number_distance(
            "Augustinergasse 3 <b>8001 Zürich</b>", "Augustinergasse", "1"
        )
        == 2
    )
    assert (
        house_number_distance(
            "Rautistrasse 365c <b>8048 Zürich</b>", "Rautistrasse", "365"
        )
        == 0
    )
    assert (
        house_number_distance(
            "Dufourstrasse 109 <b>8008 Zürich</b>", "Seefeldstrasse", "109"
        )
        is None
    )


def test_label_street_in_text():
    assert label_street_in_text(
        "Bahnhofplatz 3 <b>8001 Zürich</b>", "Bahnhofplatz, 8001 Zürich"
    )
    assert not label_street_in_text(
        "Obmannamtsgasse 2 <b>8001 Zürich</b>", "Saal 2, GZ Wipkingen, 8001 Zürich"
    )


def test_apply_geocode_sends_the_cleaned_address():
    fake = FakeGeocoder(HIT)
    doc = {
        "adresse": "Haus zum Rech, Neumarkt 4, 8001 Zürich",
        "lat": None,
        "lon": None,
    }
    out, issues, _ = apply_geocode(doc, "aktivitaet", fake)
    assert fake.calls == ["Haus zum Rech, Neumarkt 4, 8001 Zürich"]
    assert (out["lat"], out["lon"]) == (47.38, 8.54)
    assert issues == []


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (
            "Sydefädeli, Hönggerstrasse 119, 8037 Zürich",
            "Sydefädeli, Hönggerstrasse 119, 8037 Zürich",
        ),
        ("Staffelstrasse 5", "Staffelstrasse 5"),
        ("Kirchgemeindehaus, 8045 Zürich", "Kirchgemeindehaus, 8045 Zürich"),
        ("Saal, 1. OG", None),
        ("Kursraum 426", None),
        ("GZ Bachwiesen, Werkräume/Atelier", None),
        ("Restaurant Tilia", None),
        ("", None),
        (None, None),
    ],
)
def test_address_or_none_keeps_only_real_addresses(value, expected):
    assert address_or_none(value) == expected
