from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-01-01T12:00:00+01:00"


def test_bauspielplatz_affoltern_programm_cards():
    source = load_quelle_file(INSTANCE / "quellen" / "bauspielplatz-affoltern.yml")

    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://www.bauspielspass.ch/programm.html"

    rows = fetch(
        replace(source, url="file:bauspielplatz-affoltern-programm.html"), FIXTURES
    )

    assert len(rows) == 5
    assert rows[0]["image"].endswith("fruehlingserwachen.jpeg")
    assert rows[3]["image"] is None
    results = [transform_record(row, source, INSTANCE, now_iso=NOW) for row in rows]
    for result in results:
        assert not isinstance(result, TransformError), result.message
    docs = [result.document for result in results]
    assert docs[0]["titel"]["de"] == "Frühlingserwachen"
    assert docs[0]["start"].startswith("2026-03-21")
    assert docs[1]["titel"]["de"] == "Themennachmittag Schlangenbrot"
    assert docs[1]["start"].startswith("2026-04-11")
    assert "·" not in docs[1]["beschreibung"]["de"]
    assert docs[0]["adresse"] == "Fronwaldstrasse 2, 8046 Zürich"
    assert docs[0]["zielgruppen"] == ["kinder"]


def test_waldlabor_agenda_items():
    source = load_quelle_file(INSTANCE / "quellen" / "waldlabor.yml")

    assert source.adapter == "crawl"
    assert source.url == "https://www.waldlabor.ch/agenda"

    rows = fetch(replace(source, url="file:waldlabor/agenda.html"), FIXTURES)

    assert len(rows) == 2
    assert rows[0]["title"] == "Buchvernissage: «Globi und der Wald»"
    assert rows[0]["karte_datum"] == "26. November 2025"
    assert rows[0]["image"].startswith("https://cdn.prod.website-files.com/")
    result = transform_record(rows[0], source, INSTANCE, now_iso=NOW)
    assert not isinstance(result, TransformError), result.message
    assert result.document["start"] == "2025-11-26T14:00:00+01:00"
    assert "Stefano-Franscini-Platz 5" in result.document["adresse"]
    # meets at the Waldlabor on the Hönggerberg
    assert result.document["treffpunkt_id"] == "tp_waldlabor-zuerich"

    vortrag = transform_record(rows[1], source, INSTANCE, now_iso=NOW)
    assert not isinstance(vortrag, TransformError), vortrag.message
    assert vortrag.document["start"] == "2025-11-20T18:00:00+01:00"
    assert vortrag.document["adresse"].startswith("Karl-Schmid-Strasse 4")
    # at ETH Zentrum, not at the Waldlabor
    assert vortrag.document.get("treffpunkt_id") is None


def test_manual_treffpunkte_load():
    for name, titel in (
        ("waldlabor-treffpunkt", "Waldlabor Zürich"),
        ("gfa-gruenau-treffpunkt", "Gesundheitszentrum für das Alter Grünau"),
    ):
        source = load_quelle_file(INSTANCE / "quellen" / f"{name}.yml")
        assert source.adapter == "manuell"
        assert source.entitaet == "treffpunkt"
        rows = fetch(source, FIXTURES)
        assert len(rows) == 1
        result = transform_record(rows[0], source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        assert result.document["titel"]["de"] == titel
        assert result.document["adresse"]
