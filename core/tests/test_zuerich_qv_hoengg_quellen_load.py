from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-09-14T12:00:00+02:00"


def test_qv_hoengg_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")

    assert source.id == "qv-hoengg"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Zürich-Höngg"
    assert source.url == (
        "https://www.zuerich-hoengg.ch/de/veranstaltungen/alle_anlaesse"
    )
    assert source.pagination is None
    assert "beschreibung" not in (source.selectors or {})
    assert "EventDescription" not in " ".join((source.selectors or {}).values())
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == ".eventItemDate"
    assert "date" not in source.selectors

    rows = fetch(replace(source, url="file:qv-hoengg-anlaesse.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert row["url"]
        assert "/veranstaltungen/detail/" in row["url"]


def test_qv_hoengg_fixture_rows_get_start():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    rows = fetch(replace(source, url="file:qv-hoengg-anlaesse.html"), FIXTURES)

    outcomes = [transform_record(row, source, INSTANCE, now_iso=NOW) for row in rows]
    errors = [r for r in outcomes if isinstance(r, TransformError)]
    ok = [r for r in outcomes if not isinstance(r, TransformError)]

    assert not errors, errors[0].message
    assert len(ok) == len(rows)
    for result in ok:
        assert result.document["start"]
