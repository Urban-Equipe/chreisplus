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
