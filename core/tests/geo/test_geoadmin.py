import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from chreisplus.geo.geoadmin import SEARCH_URL, GeoAdminGeocoder, parse_search_payload

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "geocode"


def load(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def test_unique_allowed_origins_are_hits():
    for name, origin in (
        ("unique-address.json", "address"),
        ("unique-gazetteer.json", "gazetteer"),
        ("unique-swissnames.json", "swissnames"),
    ):
        lookup = parse_search_payload(load(name))
        assert lookup.kind == "hit"
        assert lookup.origin == origin
        assert lookup.lat == 47.38
        assert lookup.lon == 8.54


def test_zero_and_many_results():
    assert parse_search_payload(load("empty.json")).kind == "miss"
    ambiguous = parse_search_payload(load("ambiguous.json"))
    assert ambiguous.kind == "ambiguous"
    assert ambiguous.points == ((47.38, 8.54), (47.39, 8.55))


def test_zipcode_only_is_ignored_as_miss():
    lookup = parse_search_payload(
        {
            "results": [
                {"attrs": {"origin": "zipcode", "lat": 47.38, "lon": 8.54}},
                {"attrs": {"origin": "kantone", "lat": 47.38, "lon": 8.54}},
            ]
        }
    )
    assert lookup.kind == "miss"


def test_lv95_is_converted_not_stored():
    lookup = parse_search_payload(load("lv95.json"))
    assert lookup.kind == "hit"
    assert lookup.lat is not None and lookup.lon is not None
    assert 45.80 <= lookup.lat <= 47.85
    assert 5.90 <= lookup.lon <= 10.55
    assert lookup.lat != 2683450.0
    assert lookup.lon != 1247750.0


def test_mixed_crs_is_implausible():
    assert parse_search_payload(load("mixed-crs.json")).kind == "implausible"


def test_outside_switzerland_is_implausible():
    assert parse_search_payload(load("outside-ch.json")).kind == "implausible"


def test_http_error_is_not_a_miss():
    def fetch(_url: str) -> bytes:
        raise TimeoutError("down")

    lookup = GeoAdminGeocoder(fetch=fetch).geocode("Teststrasse 1")
    assert lookup.kind == "error"
    assert "down" in lookup.message


def test_non_string_origin_is_ignored():
    def fetch(_url: str) -> bytes:
        return json.dumps(
            {
                "results": [
                    {
                        "attrs": {
                            "origin": ["address"],
                            "lat": 47.38,
                            "lon": 8.54,
                        }
                    }
                ]
            }
        ).encode()

    lookup = GeoAdminGeocoder(fetch=fetch).geocode("Teststrasse 1")
    assert lookup.kind == "miss"


def test_non_string_origin_beside_allowed_is_hit():
    lookup = parse_search_payload(
        {
            "results": [
                {
                    "attrs": {
                        "origin": ["address"],
                        "lat": 47.38,
                        "lon": 8.54,
                    }
                },
                {
                    "attrs": {
                        "origin": "address",
                        "lat": 47.38,
                        "lon": 8.54,
                    }
                },
            ]
        }
    )
    assert lookup.kind == "hit"
    assert lookup.origin == "address"


def test_request_strips_venue_prefix():
    seen: list[str] = []

    def fetch(url: str) -> bytes:
        seen.append(url)
        return (FIXTURES / "unique-address.json").read_bytes()

    GeoAdminGeocoder(fetch=fetch).geocode(
        "Debattierhaus Karl der Grosse, Kirchgasse 14, 8001 Zürich"
    )
    query = parse_qs(urlparse(seen[0]).query)
    assert query["searchText"] == ["Kirchgasse 14, 8001 Zürich"]
    assert query["origins"] == ["address,gazetteer"]


def test_request_url_and_whitespace():
    seen: list[str] = []

    def fetch(url: str) -> bytes:
        seen.append(url)
        return (FIXTURES / "unique-address.json").read_bytes()

    GeoAdminGeocoder(fetch=fetch).geocode("  Teststrasse   1 ")
    parsed = urlparse(seen[0])
    assert f"{parsed.scheme}://{parsed.netloc}{parsed.path}" == SEARCH_URL
    query = parse_qs(parsed.query)
    assert query["searchText"] == ["Teststrasse 1"]
    assert query["type"] == ["locations"]
    assert query["origins"] == ["address,gazetteer"]
    assert query["sr"] == ["4326"]
    assert query["limit"] == ["5"]


def _row(label: str, lat: float, lon: float, origin: str = "address") -> dict:
    return {"attrs": {"origin": origin, "label": label, "lat": lat, "lon": lon}}


class FakeSearchServer:
    """Answers SearchServer requests by searchText; unknown texts are empty."""

    def __init__(self, answers: dict[str, list[dict]]):
        self.answers = answers
        self.texts: list[str] = []

    def __call__(self, url: str) -> bytes:
        text = parse_qs(urlparse(url).query)["searchText"][0]
        self.texts.append(text)
        return json.dumps({"results": self.answers.get(text, [])}).encode()


def test_street_without_designator_is_found():
    server = FakeSearchServer(
        {
            "Neumarkt 4, 8001 Zürich": [
                _row("Neumarkt 4 <b>8001 Zürich</b>", 47.3724, 8.5457)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode(
        "Haus zum Rech, Neumarkt 4, 8001 Zürich"
    )
    assert server.texts == ["Neumarkt 4, 8001 Zürich"]
    assert lookup.kind == "hit"
    assert (lookup.lat, lookup.lon) == (47.3724, 8.5457)


def test_exact_house_number_wins_over_letter_suffix():
    server = FakeSearchServer(
        {
            "Höhenring 56": [
                _row("Höhenring 56 <b>8052 Zürich</b>", 47.4202, 8.5410),
                _row("Höhenring 56a <b>8052 Zürich</b>", 47.4204, 8.5412),
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode(
        "Markuskirche, Kirchgemeindesaal, Höhenring 56"
    )
    assert lookup.kind == "hit"
    assert lookup.label == "Höhenring 56 <b>8052 Zürich</b>"


def test_same_street_in_two_towns_stays_ambiguous_with_points():
    server = FakeSearchServer(
        {
            "Jungstrasse 9": [
                _row("Jungstrasse 9 <b>4056 Basel</b>", 47.5677, 7.5801),
                _row("Jungstrasse 9 <b>8050 Zürich</b>", 47.4146, 8.5445),
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Bücherraum f, Jungstrasse 9")
    assert lookup.kind == "ambiguous"
    assert lookup.points == ((47.5677, 7.5801), (47.4146, 8.5445))


def test_fuzzy_results_on_other_streets_are_a_miss():
    # SearchServer answers an unknown street with any street of that number.
    server = FakeSearchServer(
        {
            "Seefeldstrasse 109, 8008": [
                _row("Dufourstrasse 109 <b>8008 Zürich</b>", 47.3585, 8.5526)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Seefeldstrasse 109, 8008")
    assert lookup.kind == "miss"
    assert lookup.message == "no geocoder result for Seefeldstrasse 109"


def test_typo_in_street_is_accepted_within_postal_code():
    server = FakeSearchServer(
        {
            "Schaffauserstrasse 463, 8052 Zürich": [
                _row("Schaffhauserstrasse 463 <b>8052 Zürich</b>", 47.4191, 8.5473)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode(
        "Schaffauserstrasse 463, 8052 Zürich"
    )
    assert lookup.kind == "hit"


def test_exact_street_beats_typo_neighbour():
    server = FakeSearchServer(
        {
            "Bergstrasse 5, 8008 Zürich": [
                _row("Burgstrasse 5 <b>8008 Zürich</b>", 47.36, 8.55),
                _row("Bergstrasse 5 <b>8008 Zürich</b>", 47.37, 8.56),
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Bergstrasse 5, 8008 Zürich")
    assert lookup.kind == "hit"
    assert lookup.label == "Bergstrasse 5 <b>8008 Zürich</b>"


def test_unofficial_locality_retries_with_postal_code():
    server = FakeSearchServer(
        {
            "Schwandenholzstrasse 157, 8046": [
                _row("Schwandenholzstrasse 157 <b>8052 Zürich</b>", 47.4235, 8.5253)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode(
        "Wiese beim Waidhof, Schwandenholzstrasse 157, 8046 Seebach"
    )
    assert server.texts == [
        "Schwandenholzstrasse 157, 8046 Seebach",
        "Schwandenholzstrasse 157, 8046",
    ]
    assert lookup.kind == "hit"


def test_range_tries_first_then_last_number():
    server = FakeSearchServer(
        {
            "Stampfenbachstrasse 130, 8006": [
                _row("Stampfenbachstrasse 130 <b>8006 Zürich</b>", 47.3855, 8.5401)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Stampfenbachstrasse 116-130, 8006")
    assert server.texts == [
        "Stampfenbachstrasse 116, 8006",
        "Stampfenbachstrasse 130, 8006",
    ]
    assert lookup.kind == "hit"


def test_missing_house_number_uses_a_close_neighbour_on_the_same_street():
    server = FakeSearchServer(
        {
            "Augustinergasse 1, 8001 Zürich": [
                _row("Augustinergasse 5 <b>8001 Zürich</b>", 47.3716, 8.5401),
                _row("Augustinergasse 3 <b>8001 Zürich</b>", 47.3715, 8.5402),
                _row("Bahnhofstrasse 1 <b>8001 Zürich</b>", 47.3700, 8.5390),
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Augustinergasse 1, 8001 Zürich")
    assert lookup.kind == "hit"
    assert lookup.label == "Augustinergasse 3 <b>8001 Zürich</b>"
    assert lookup.message == "nearest house number to Augustinergasse 1"


def test_far_house_number_on_the_same_street_is_a_miss():
    server = FakeSearchServer(
        {
            "Birchstrasse 180c, 8052 Zürich": [
                _row("Birchstrasse 231 <b>8052 Zürich</b>", 47.4185, 8.5381)
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Birchstrasse 180c, 8052 Zürich")
    assert lookup.kind == "miss"


def test_venue_name_never_becomes_a_street_hit():
    server = FakeSearchServer(
        {
            "Kirchenturm Guthirt": [
                _row(
                    "<i>Quartier</i> <b>Guthirt</b> (ZG) - Zug",
                    47.1828,
                    8.5252,
                    "gazetteer",
                ),
                _row(
                    "<i>Ort</i> <b>Gotthard</b> (ZH) - Maur",
                    47.3282,
                    8.6823,
                    "gazetteer",
                ),
            ],
            "GZ Höngg": [],
            "Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich": [
                _row("Obmannamtsgasse 2 <b>8001 Zürich</b>", 47.3719, 8.5463),
                _row("Florhofgasse 2 <b>8001 Zürich</b>", 47.3723, 8.5491),
            ],
            "tbd.": [_row("Tobelhofstrasse 2 <b>8044 Zürich</b>", 47.38, 8.57)],
        }
    )
    geocoder = GeoAdminGeocoder(fetch=server)
    assert geocoder.geocode("Ort: Kirchenturm Guthirt").kind == "ambiguous"
    assert geocoder.geocode("GZ Höngg").kind == "miss"
    saal = geocoder.geocode("Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich")
    assert saal.kind == "miss"
    assert saal.points == ()
    assert geocoder.geocode("tbd.").kind == "miss"
    assert server.texts == [
        "Kirchenturm Guthirt",
        "GZ Höngg",
        "Saal 2, Gemeinschaftszentrum Wipkingen, 8001 Zürich",
        "tbd.",
    ]


def test_place_query_keeps_addresses_on_the_named_street():
    server = FakeSearchServer(
        {
            "Bahnhofplatz, 8001 Zürich": [
                _row("Bahnhofplatz 1 <b>8001 Zürich</b>", 47.3768, 8.5411),
                _row("Bahnhofplatz 2 <b>8001 Zürich</b>", 47.3767, 8.5408),
            ]
        }
    )
    lookup = GeoAdminGeocoder(fetch=server).geocode("Bahnhofplatz, 8001 Zürich")
    assert lookup.kind == "ambiguous"
    assert len(lookup.points) == 2


def test_error_on_a_fallback_search_is_reported():
    calls: list[str] = []

    def fetch(url: str) -> bytes:
        calls.append(url)
        if len(calls) == 1:
            return json.dumps({"results": []}).encode()
        raise TimeoutError("down")

    lookup = GeoAdminGeocoder(fetch=fetch).geocode(
        "Schwandenholzstrasse 157, 8046 Seebach"
    )
    assert len(calls) == 2
    assert lookup.kind == "error"
