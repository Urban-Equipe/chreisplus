"""Höngg choirs, orchestra, theatre, Zeitgut, cafeterias and Ressourcen."""

from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def _documents(quelle: str, fixture: str | None = None) -> list[dict]:
    source = load_quelle_file(INSTANCE / "quellen" / quelle)
    if fixture is not None:
        source = replace(source, url=f"file:hoengg-b/{fixture}")
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    assert len({doc["id"] for doc in documents}) == len(documents)
    return documents


@pytest.mark.parametrize(
    ("quelle", "adapter", "entitaet"),
    [
        ("zfb-hoengg.yml", "crawl", "aktivitaet"),
        ("cantata-nova.yml", "crawl", "aktivitaet"),
        ("gospelsingers.yml", "crawl", "aktivitaet"),
        ("musicalprojekt-zh10.yml", "crawl", "aktivitaet"),
        ("sinfonietta-hoengg.yml", "crawl", "aktivitaet"),
        ("zeitgut-anlaesse.yml", "rest", "aktivitaet"),
        ("hoengg-gastronomie-treffpunkte.yml", "manuell", "treffpunkt"),
        ("hoengg-ressourcen.yml", "manuell", "ressource"),
    ],
)
def test_sources_load(quelle, adapter, entitaet):
    source = load_quelle_file(INSTANCE / "quellen" / quelle)

    assert source.adapter == adapter
    assert source.entitaet == entitaet
    assert source.aktiv is True


def test_zfb_has_one_activity_per_show_with_its_own_clock():
    docs = _documents("zfb-hoengg.yml", "zfb.html")

    assert [doc["start"] for doc in docs] == [
        "2027-04-03T19:30:00+02:00",
        "2027-04-04T14:30:00+02:00",
        "2027-04-08T19:30:00+02:00",
        "2027-04-09T19:30:00+02:00",
        "2027-04-10T19:30:00+02:00",
        "2027-04-11T14:30:00+02:00",
    ]


def test_cantata_nova_skips_baden_and_ascona_and_gives_the_church_address():
    docs = _documents("cantata-nova.yml", "cantata-nova.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "„dich, mich“",
        "Karfreitag",
        "Ostern",
        "„There is Sweet Music“",
        "Allerheiligen",
        "Advent",
    ]
    assert docs[3]["start"] == "2026-06-21T18:00:00+02:00"
    assert docs[0]["adresse"].endswith("Limmattalstrasse 146, 8049 Zürich")


def test_gospelsingers_reads_date_and_venue_divs_and_skips_other_places():
    docs = _documents("gospelsingers.yml", "gospelsingers.html")

    assert len(docs) == 7
    # the heading year ("Gottesdienst 2026") dates the past "Sonntag 6. Dezember"
    assert docs[0]["start"] == "2026-12-06T10:00:00+01:00"
    assert docs[2]["titel"]["de"] == "Gospelsingers: kath. Kirche Guthirt"
    assert docs[2]["adresse"] == "Guthirtstrasse 3, 8037 Zürich"
    assert docs[-1]["start"] == "2027-01-24T15:00:00+01:00"


def test_musicalprojekt_lists_each_show():
    docs = _documents("musicalprojekt-zh10.yml", "musicalprojekt.html")

    assert [doc["start"][:16] for doc in docs] == [
        "2027-03-05T20:00",
        "2027-03-06T20:00",
        "2027-03-07T15:00",
        "2027-03-12T20:00",
        "2027-03-13T20:00",
    ]
    assert docs[0]["adresse"].endswith("Ackersteinstrasse 190, 8049 Zürich")


def test_musicalprojekt_reads_the_grid_layout_and_the_show_name():
    # since late 2026 the dates sit in a grid beside the flyer; the donation
    # grid further down has the same layout and is left out
    docs = _documents("musicalprojekt-zh10.yml", "musicalprojekt-2027.html")

    assert [doc["start"][:16] for doc in docs] == [
        "2027-03-05T20:00",
        "2027-03-06T20:00",
        "2027-03-07T15:00",
        "2027-03-12T20:00",
        "2027-03-13T20:00",
    ]
    assert {doc["titel"]["de"] for doc in docs} == {
        "Musicalprojekt Zürich 10: Who The F*ck is Alice"
    }


def test_sinfonietta_reads_the_concert_after_the_heading():
    source = load_quelle_file(INSTANCE / "quellen" / "sinfonietta-hoengg.yml")
    source = replace(source, url="file:hoengg-b/sinfonietta.html")
    (row,) = fetch(source, FIXTURES)
    (doc,) = _documents("sinfonietta-hoengg.yml", "sinfonietta.html")

    assert row["image"].endswith("selena_plain-1024x985.jpeg")
    assert doc["titel"]["de"] == "Sinfonietta Höngg: Winterkonzert"
    assert doc["start"] == "2027-01-24T17:00:00+01:00"
    assert doc["adresse"] == "Ackersteinstrasse 190, Zürich-Höngg"


def test_zeitgut_events_come_from_the_calendar_api():
    docs = _documents("zeitgut-anlaesse.yml", "zeitgut-events.json")

    assert docs[1]["titel"]["de"] == "Stammtisch Höngg: Weinbeiz – Zweifel 1898"
    assert docs[1]["start"] == "2027-01-13T18:00:00"
    assert docs[1]["ende"] == "2027-01-13T20:00:00"


def test_cafeterias_are_treffpunkte_with_opening_hours():
    docs = _documents("hoengg-gastronomie-treffpunkte.yml")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Cafeteria Riedhof",
        "Restaurant Am Brühlbach",
    ]
    assert docs[0]["oeffnungszeiten"][0]["wochentage"]["sonntag"] == "08:00–17:00"
    assert docs[1]["kontakt"]["email"] == "restaurant@ambruehlbach.ch"


def test_ressourcen_are_rentable_without_detail_page():
    docs = _documents("hoengg-ressourcen.yml")

    assert {doc["ressourcenart"] for doc in docs} == {"material", "raeume"}
    assert {doc["zugang"] for doc in docs} == {"mietbar"}


def test_zeitgut_categories_come_from_the_event_categories():
    docs = _documents("zeitgut-anlaesse.yml", "zeitgut-events.json")

    by_title = {doc["titel"]["de"]: doc["kategorien"] for doc in docs}
    assert by_title["Digitale Unterstützung bei Guthirt"] == ["lernen"]
    assert by_title["Stammtisch Höngg: Weinbeiz – Zweifel 1898"] == ["treffen"]
