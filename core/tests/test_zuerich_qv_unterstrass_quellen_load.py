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


def test_qv_unterstrass_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-unterstrass.yml")

    assert source.id == "qv-unterstrass"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Unterstrass"
    assert source.url == "https://www.unterstrass.ch/category/event/"
    assert source.pagination is None
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == "::html"
    assert "date" not in source.selectors
    assert source.follow is not None
    assert source.follow.url_field == "url"
    assert source.follow.required is False

    rows = fetch(replace(source, url="file:qv-unterstrass.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"] or row["url"]
        assert row["url"] == "file:qv-unterstrass-detail.html"
        assert row["image"].startswith("https://www.unterstrass.ch/")
        assert "Treffpunkt im Quartier" in row["detail"]


def test_qv_unterstrass_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-unterstrass.yml")
    rows = fetch(replace(source, url="file:qv-unterstrass.html"), FIXTURES)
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
    dated = [
        result
        for result in ok
        if result.document.get("start") or result.document.get("wiederholung")
    ]
    assert len(dated) > 1
    for result in dated:
        assert result.document["titel"]["de"]
        assert "Treffpunkt im Quartier" in result.document["beschreibung"]["de"]


def test_qv_unterstrass_cut_off_teaser_is_no_clock():
    # The listing teaser ends "Baröffnung 1..."; the "1" is cut off, not 01:00.
    source = load_quelle_file(INSTANCE / "quellen" / "qv-unterstrass.yml")
    rows = fetch(replace(source, url="file:qv-unterstrass-teaser.html"), FIXTURES)

    assert len(rows) == 1
    assert "Baröffnung 1..." in rows[0]["karte_datum"]
    result = transform_record(rows[0], source, INSTANCE, now_iso=NOW)
    assert isinstance(result, TransformOutcome), result
    assert result.document["start"] == "2026-12-16T00:00:00+01:00"
    assert result.document["ende"] is None
