from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.adapters import crawl
from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-09T12:00:00+01:00"


def _load(name: str):
    return load_quelle_file(INSTANCE / "quellen" / f"{name}.yml")


@pytest.fixture
def restaurant_source(monkeypatch):
    """The listing comes from a fixture; the detail pages are read from files
    named like the last part of the real (site-relative) link."""
    source = _load("gesundheitszentren-restaurants")
    real_get = crawl.get_payload
    requested: list[str] = []

    def get_payload(url, fixtures_dir, http=None):
        if url.startswith("https://www.stadt-zuerich.ch/gesundheitszentren/"):
            requested.append(url)
            name = url.rsplit("/", 1)[1].removesuffix(".html")
            return (
                FIXTURES / "gesundheitszentren" / f"restaurant-{name}.html"
            ).read_bytes()
        return real_get(url, fixtures_dir, http)

    monkeypatch.setattr(crawl, "get_payload", get_payload)
    return replace(source, url="file:gesundheitszentren/restaurants.json"), requested


def test_restaurants_config():
    source = _load("gesundheitszentren-restaurants")

    assert source.adapter == "rest"
    assert source.entitaet == "treffpunkt"
    assert source.follow is not None
    assert source.skip_records is not None


def test_restaurants_listing_is_followed_to_the_detail_pages(restaurant_source):
    source, requested = restaurant_source

    rows = fetch(source, FIXTURES)

    # the placeholder page is skipped, the site-relative links are made absolute
    assert [row["heading"] for row in rows] == [
        "Bistro Im Winkel",
        "Restaurant Farfalla",
        "Restaurant Rondino",
    ]
    assert requested == [
        "https://www.stadt-zuerich.ch/gesundheitszentren/de/quartier/restaurants/"
        f"{name}.html"
        for name in ("bistro-im-winkel", "farfalla", "rondino")
    ]


def test_restaurants_become_treffpunkte_with_address_hours_and_image(
    restaurant_source,
):
    source, _ = restaurant_source
    documents = {}
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents[row["heading"]] = result.document

    rondino = documents["Restaurant Rondino"]
    assert rondino["adresse"] == "Lindenbachstrasse 1, 8006 Zürich"
    assert rondino["kategorien"] == ["essen"]
    assert rondino["weblokalisierung"].endswith("/restaurants/rondino.html")
    assert rondino["kontakt"]["telefonnummern"] == ["+41 44 414 09 00"]
    tage = rondino["oeffnungszeiten"][0]["wochentage"]
    assert tage["montag"] == "08.00–16.30"
    assert tage["freitag"] == "08.00–16.30"
    assert tage["samstag"] == "13.30–16.30"
    assert tage["sonntag"] == "08.00–16.30"
    assert "Gesundheitszentrum" in rondino["beschreibung"]["de"]

    # "Täglich" fills every day, single days stay as they are
    farfalla = documents["Restaurant Farfalla"]["oeffnungszeiten"][0]["wochentage"]
    assert set(farfalla.values()) == {"08.30–16.30"}
    assert len(farfalla) == 7
    winkel = documents["Bistro Im Winkel"]["oeffnungszeiten"][0]["wochentage"]
    assert winkel["montag"] == "10.00–17.00"
    assert winkel["mittwoch"] == "10.00–19.00"


def test_veranstaltungen_merge_dates_per_event_and_map_categories():
    source = replace(
        _load("gesundheitszentren-veranstaltungen"),
        url="file:gesundheitszentren/veranstaltungen.json",
    )
    assert source.entitaet == "aktivitaet"

    rows = fetch(source, FIXTURES)
    documents = {}
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents[row["heading"]] = result.document

    # one Aktivität per page, the dates of the recurring ones are merged
    assert len(rows) == 3
    computercorner = documents["Computercorner"]
    assert computercorner["kategorien"] == ["lernen"]
    assert computercorner["adresse"].startswith("Gesundheitszentrum")
    assert "weitere Daten" not in computercorner["adresse"]
    assert documents["DenkFit im Zentrum"]["kategorien"] == ["treffen"]
    assert computercorner["zielgruppen"] == ["senioren"]
    assert documents["DenkFit im Zentrum"]["zielgruppen"] == ["senioren"]
    assert rows[0]["image"].startswith("https://s7g10.scene7.com/")
    assert "?" not in computercorner["weblokalisierung"]
    assert computercorner["wiederholung"].endswith("2 Termine")


def test_spitalgastronomie_has_two_treffpunkte_with_hours():
    source = _load("gesundheitszentren-spitalgastronomie")
    documents = {}
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents[row["titel"]] = result.document

    assert sorted(documents) == ["Restaurant Triemli", "Restaurant Waid"]
    triemli = documents["Restaurant Triemli"]
    assert triemli["kategorien"] == ["essen"]
    assert triemli["adresse"] == "Birmensdorferstrasse 497, 8063 Zürich"
    tage = triemli["oeffnungszeiten"][0]["wochentage"]
    assert tage["montag"] == "06:30–19:30"
    assert tage["sonntag"] == "06:30–19:00"


def test_ressourcen_cover_room_rental_and_volunteering():
    source = _load("gesundheitszentren-ressourcen")
    documents = {}
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents[row["id"]] = result.document

    assert documents["gfa-raumvermietung"]["zugang"] == "mietbar"
    assert documents["gfa-freiwilligenarbeit"]["ressourcenart"] == "wissen"
