import shutil
from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-09T12:00:00+01:00"


def _source():
    source = load_quelle_file(INSTANCE / "quellen" / "midnight-sports.yml")
    return replace(source, url="file:midnight-sports/standorte.html")


def test_midnight_sports_config():
    source = load_quelle_file(INSTANCE / "quellen" / "midnight-sports.yml")

    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://www.oja.ch/einrichtungen/midnight-sports/"
    assert source.external_id_path == "termin_id"
    assert source.follow is not None
    assert source.follow.refetch is True
    assert source.split_termine is not None
    assert source.split_termine.liste == "termine"


def test_midnight_sports_one_record_per_standort_and_saturday():
    rows = fetch(_source(), FIXTURES)

    # the team tile is not a Standort
    assert {row["title"] for row in rows} == {
        "Midnight-Sports Affoltern",
        "Midnight-Sports Sihlfeld",
    }
    affoltern = [row for row in rows if row["title"].endswith("Affoltern")]
    sihlfeld = [row for row in rows if row["title"].endswith("Sihlfeld")]
    assert [row["karte_datum"] for row in affoltern] == [
        "24.10.2026",
        "14.11.2026",
        "16.01.2027",
    ]
    assert [row["karte_datum"] for row in sihlfeld] == [
        "24.10.2026",
        "31.10.2026",
        "05.12.2026",
        "12.12.2026",
        "06.03.2027",
        "13.03.2027",
        "20.03.2027",
    ]
    assert len({row["termin_id"] for row in rows}) == len(rows)
    assert all("termine" not in row for row in rows)


def test_midnight_sports_rows_get_clock_place_and_description():
    source = _source()
    rows = fetch(source, FIXTURES)

    documents = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)

    first = documents[0]
    assert first["titel"]["de"] == "Midnight-Sports Affoltern"
    assert first["start"] == "2026-10-24T19:00:00+02:00"
    assert first["ende"] == "2026-10-24T22:00:00+02:00"
    assert first["adresse"] == "Turnhalle Wolfsblick, Im Isengrind 15, 8046 Zürich"
    assert first["weblokalisierung"].endswith("midnight-sports-affoltern.html")
    assert "12 bis 20 Jahren" in first["beschreibung"]["de"]
    assert "Unihockey" in first["beschreibung"]["de"]
    assert first["kategorien"] == ["spielen", "treffen"]

    sihlfeld_march = next(
        doc
        for doc in documents
        if doc["titel"]["de"].endswith("Sihlfeld")
        and doc["start"].startswith("2027-03-20")
    )
    assert sihlfeld_march["start"] == "2027-03-20T20:00:00+01:00"
    assert sihlfeld_march["ende"] == "2027-03-20T23:00:00+01:00"
    assert len({doc["id"] for doc in documents}) == len(documents)


def test_midnight_sports_fails_when_a_standort_page_is_missing(tmp_path: Path):
    # Without its page a Standort has no dates; a run that went on would
    # delete its stored Saturdays, so the fetch fails and they are kept.
    fixtures = tmp_path / "fixtures"
    shutil.copytree(FIXTURES / "midnight-sports", fixtures / "midnight-sports")
    (fixtures / "midnight-sports" / "midnight-sports-sihlfeld.html").unlink()

    with pytest.raises(ValueError, match="split_termine"):
        fetch(_source(), fixtures)
