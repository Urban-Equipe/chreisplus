from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_altstadthaus_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "altstadthaus.yml")

    assert source.id == "altstadthaus"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Altstadthaus"
    assert source.organisation["adresse"] == "Obmannamtsgasse 15, 8001 Zürich"
    assert source.url == ("https://www.altstadthaus.ch/programm/angebote-altstadthaus")
    assert source.pagination is None
    assert "beschreibung" not in (source.selectors or {})
    assert source.item_selector == "div.event-list-item"
    assert source.selectors is not None
    assert source.selectors["title"] == ".event-list-info strong"
    assert source.selectors["date"] == ".event-list-date"
    assert source.selectors["time"] == ".event-list-time"
    assert source.selectors["url"] == "a::attr(href)"

    rows = fetch(
        replace(source, url="file:altstadthaus-angebote.html", follow=None), FIXTURES
    )

    assert len(rows) >= 1
    for row in rows:
        assert row["title"]
        assert row["date"]
        assert any(ch.isdigit() for ch in row["date"])
        assert row["url"]
        assert "angebote-altstadthaus" in row["url"]
