from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformOutcome, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def _source():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-affoltern.yml")
    return replace(source, url="file:qv-affoltern.html")


def test_qv_affoltern_detail_page_gives_location_and_address():
    source = _source()
    assert source.follow is not None
    assert source.follow.required is False

    rows = fetch(source, FIXTURES)

    assert [row["title"] for row in rows] == ["Seniorenvortrag", "Weihnachtsmarkt"]
    vortrag, markt = rows
    assert markt["location"] == "Gesundheitszentrum für das Alter Wolfswinkel"
    # street and town are two lines on the page
    assert markt["adresse"] == "Wolfswinkel 9, 8046 Zürich"
    # the teaser text that follows the facts is not part of the address
    assert "Advent" not in markt["adresse"]
    assert vortrag["location"] is None
    assert vortrag["adresse"] is None


def test_qv_affoltern_documents_get_address():
    source = _source()
    rows = fetch(source, FIXTURES)

    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs.append(result.document)

    vortrag, markt = docs
    # the audience from the title's words only
    assert vortrag["zielgruppen"] == ["senioren"]
    assert "zielgruppen" not in markt
    assert markt["adresse"] == (
        "Gesundheitszentrum für das Alter Wolfswinkel, Wolfswinkel 9, 8046 Zürich"
    )
    assert markt["start"] == "2026-11-29T11:00:00+01:00"
    assert "Weihnachtsmarkt" in markt["beschreibung"]["de"]
    assert vortrag.get("adresse") is None
    assert vortrag["start"] == "2026-11-04T14:30:00+01:00"
