from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import (
    TransformError,
    TransformOutcome,
    transform_record,
)
from chreisplus.transform.veranstalter import VeranstalterResolver

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-09-14T12:00:00+02:00"


def test_qv_wiedikon_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wiedikon.yml")

    assert source.id == "qv-wiedikon"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Wiedikon"
    assert source.url == "https://www.quartierverein-wiedikon.ch/event-list"
    assert source.pagination is None
    # the event page only gives the full-size picture
    assert source.follow is not None
    assert set(source.follow.selectors) == {"image"}
    assert source.media is not None
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == '[data-hook="date"]'
    assert "date" not in source.selectors

    rows = fetch(replace(source, url="file:qv-wiedikon.html", follow=None), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert row["url"]
        assert row["adresse"]
        assert "/event-details/" in row["url"]


def test_qv_wiedikon_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wiedikon.yml")
    rows = fetch(replace(source, url="file:qv-wiedikon.html", follow=None), FIXTURES)
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)

    outcomes: list[TransformOutcome | TransformError] = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        if isinstance(result, TransformOutcome):
            doc, _ = resolver.apply_to_document(row, result.document)
            outcomes.append(TransformOutcome(document=doc, issues=result.issues))
        else:
            outcomes.append(result)
    errors = [r for r in outcomes if isinstance(r, TransformError)]
    ok = [r for r in outcomes if not isinstance(r, TransformError)]

    assert not errors, errors[0].message
    assert len(ok) == len(rows)
    for result in ok:
        assert result.document["start"] or result.document.get("wiederholung")
