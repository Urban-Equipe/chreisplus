from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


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

    rows = fetch(replace(source, url="file:qv-hoengg-anlaesse.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["date"]
        assert row["url"]
        assert "alle_anlaesse?ID=" in row["url"]
