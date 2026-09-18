from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_qv_zuerich1_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-zuerich1.yml")

    assert source.id == "qv-zuerich1"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.lizenz == "urheberrecht-vorbehalten"
    assert source.organisation["name"] == "Quartierverein Zürich 1 r.d.L."
    assert source.url == "https://www.zuerich1.ch/agenda"
    assert source.pagination is None
    assert "beschreibung" not in (source.selectors or {})
    assert "list-item-text" not in " ".join((source.selectors or {}).values())
    assert source.item_selector == ".js-item"
    assert source.selectors is not None
    assert source.selectors["title"] == ".list-item-main h3.h2"
    assert source.selectors["karte_datum"] == ".list-item-main .list-item-date"
    assert source.selectors["url"] == "a.list-ical::attr(href)"
    assert "weblokalisierung" not in (source.mapping or {})
    assert (source.defaults or {}).get("weblokalisierung") == (
        "https://www.zuerich1.ch/agenda"
    )

    rows = fetch(replace(source, url="file:qv-zuerich1-agenda.html"), FIXTURES)

    assert len(rows) >= 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert any(ch.isdigit() for ch in row["karte_datum"])
        assert row["url"]
        assert "ical.php?id=" in row["url"]
