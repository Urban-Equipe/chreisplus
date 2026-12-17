"""Höngg clubs and events without a feed: one crawl source each."""

from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-09T12:00:00+01:00"


def _documents(quelle: str, fixture: str) -> list[dict]:
    source = load_quelle_file(INSTANCE / "quellen" / quelle)
    source = replace(source, url=f"file:hoengg/{fixture}")
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    assert len({doc["id"] for doc in documents}) == len(documents)
    return documents


@pytest.mark.parametrize(
    ("quelle", "url"),
    [
        ("kulturbox-hoengg.yml", "https://www.kulturbox-hoengg.ch/"),
        ("frauenchor-hoengg.yml", "https://www.frauenchorhoengg.ch/aktuelles/konzerte"),
        ("jazz-circle-hoengg.yml", "https://www.jazzinhoengg.ch/Jahresprogramm.html"),
        ("maennerchor-hoengg.yml", "https://maennerchor-hoengg.ch/events/"),
        ("musikverein-hoengg.yml", "https://hoenggermusik.ch/konzerte-2/"),
        ("wuemmetfaescht.yml", "https://www.wuemmetfaescht.ch/"),
    ],
)
def test_hoengg_sources_are_crawled_aktivitaeten(quelle, url):
    source = load_quelle_file(INSTANCE / "quellen" / quelle)

    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.url == url
    assert source.aktiv is True


def test_kulturbox_reads_text_from_the_row_after_each_heading():
    docs = _documents("kulturbox-hoengg.yml", "kulturbox.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Höngger Adventsapéro",
        "Jozo Brica",
    ]
    assert [doc["start"][:10] for doc in docs] == ["2026-12-11", "2027-02-05"]
    assert docs[0]["adresse"] == "Höngger Zeitung, Meierhofplatz 2, 8049 Zürich"
    assert docs[1]["adresse"] == (
        "Ref. Kirchgemeindehaus Höngg, Ackersteinstrasse 190, 8049 Zürich"
    )
    assert "Zeit: 16–20 Uhr" in docs[0]["beschreibung"]["de"]


def test_frauenchor_reads_dates_left_of_each_heading():
    docs = _documents("frauenchor-hoengg.yml", "frauenchor.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Adventskonzerte im Tertianum und im Riedhof",
        "Klassische Werke von Haydn & Mozart",
    ]
    assert docs[0]["start"] == "2026-12-02T00:00:00+01:00"
    assert docs[1]["start"] == "2027-04-10T19:00:00+02:00"
    # the second date stays readable in the text
    assert "16. Dezember 2026" in docs[0]["beschreibung"]["de"]
    assert "11. April 2027 17 Uhr" in docs[1]["beschreibung"]["de"]


def test_jazz_circle_takes_clock_and_place_from_the_event_page():
    docs = _documents("jazz-circle-hoengg.yml", "jazz-jahresprogramm.html")

    trombonade, hegi = docs
    assert trombonade["start"] == "2026-10-29T19:30:00+01:00"
    assert trombonade["ende"] == "2026-10-29T22:00:00+01:00"
    assert trombonade["adresse"].startswith("Limmattalstrasse 371")
    assert trombonade["weblokalisierung"].endswith("_Events/2026-10-29_Trombonade.html")
    assert "Reservation" not in trombonade["beschreibung"]["de"]
    # no event page yet: listing date ("3.Dezember 2026"), programme page, Grünwald
    assert hegi["start"] == "2026-12-03T00:00:00+01:00"
    assert hegi["weblokalisierung"] == "https://www.jazzinhoengg.ch/Jahresprogramm.html"
    assert hegi["adresse"] == "Regensdorferstrasse 237, 8049 Zürich"


def test_maennerchor_reads_the_events_table():
    docs = _documents("maennerchor-hoengg.yml", "maennerchor.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Auftritt beim Advents-Apéro",
        "Auftritt Residenz Riedhof",
    ]
    assert docs[0]["start"] == "2026-12-11T17:00:00+01:00"
    assert docs[1]["start"] == "2027-01-16T09:30:00+01:00"
    assert docs[1]["ende"] == "2027-01-16T11:00:00+01:00"


def test_musikverein_keeps_repeated_titles_apart():
    docs = _documents("musikverein-hoengg.yml", "musikverein.html")

    assert [doc["titel"]["de"] for doc in docs] == [
        "Neujahrskonzert 2027",
        "Sommerkonzert",
        "Sommerkonzert",
    ]
    assert docs[0]["start"] == "2027-01-23T20:00:00+01:00"
    assert docs[0]["ende"] == "2027-01-23T22:00:00+01:00"
    assert docs[2]["adresse"] == "Röschibachplatz, 8037 Zürich, Switzerland"


def test_wuemmetfaescht_is_the_next_festival():
    docs = _documents("wuemmetfaescht.yml", "wuemmetfaescht.html")

    assert len(docs) == 1
    assert docs[0]["titel"]["de"] == "47. Höngger Wümmetfäscht"
    assert docs[0]["start"] == "2028-09-22T00:00:00+02:00"
    assert docs[0]["ende"] == "2028-09-25T00:00:00+02:00"
    assert docs[0]["kategorien"] == ["treffen", "essen"]


def test_kath_hoengg_pages_the_verowa_agenda_and_keeps_activities_only():
    source = load_quelle_file(INSTANCE / "quellen" / "kath-hoengg.yml")
    assert source.url == "https://kathhoengg.ch/agenda/"
    source = replace(
        source,
        pagination={
            **source.pagination,
            "url_template": "file:kath-hoengg/agenda-{n}.json",
        },
        follow=None,
    )
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    docs = {doc["titel"]["de"]: doc for doc in documents}
    # the audience only from the title's words
    assert docs["Turnen 60+"]["zielgruppen"] == ["senioren"]
    assert "zielgruppen" not in docs["Snowweekend"]

    # services, rehearsals and cancelled dates are left out; batch 3 is empty
    assert sorted(docs) == [
        "Adventskalendergeschichten",
        "Adventskalendergeschichten «Marfa’s Lichter»",
        "Snowweekend",
        'Trauer-Treff: "Trauer - Wir reden darüber"',
        "Turnen 60+",
    ]
    marfa = docs["Adventskalendergeschichten «Marfa’s Lichter»"]
    assert marfa["start"] == "2026-12-09T17:30:00+01:00"
    assert marfa["ende"] == "2026-12-09T18:00:00+01:00"
    assert marfa["adresse"] == "Limmattalstrasse 146, 8049 Zürich"
    # links resolve against the batch URL (here the fixture file)
    assert marfa["weblokalisierung"].endswith("/veranstaltung/27450/")
    assert marfa["beschreibung"]["de"] == "Ort: Kirche"
    # a range in the time field wins over the first day's data-date
    advent = docs["Adventskalendergeschichten"]
    assert (advent["start"][:10], advent["ende"][:10]) == ("2026-12-01", "2026-12-24")
    assert docs['Trauer-Treff: "Trauer - Wir reden darüber"']["adresse"] == (
        "Bauherrenstrasse 53, 8049 Zürich"
    )
    # trips far away have no address
    assert docs["Snowweekend"].get("adresse") is None
