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
NOW = "2026-10-26T12:00:00+01:00"


def test_qv_wollishofen_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wollishofen.yml")

    assert source.id == "qv-wollishofen"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Wollishofen"
    assert source.organisation["website"] == "https://www.wollishofen-zh.ch"
    assert source.url == "https://www.wollishofen-zh.ch/events"
    assert source.external_id_path == "url"
    assert source.item_selector == "#comp-kodh11jn div.wixui-rich-text"
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == "::plus-root(h1)"
    assert source.selectors["title"] == 'span[style*="font-weight:bold"]'
    assert source.selectors["image"] == "img::preceding(src)"
    assert (source.defaults or {}).get("kategorien") == ["treffen"]
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.media is not None
    assert source.media.type == "http_images"

    rows = fetch(replace(source, url="file:qv-wollishofen.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"] or row["url"]
        assert row["url"].startswith("https://www.wollishofen-zh.ch/")
        assert row["image"].startswith("https://example.org/")


def test_qv_wollishofen_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wollishofen.yml")
    rows = fetch(replace(source, url="file:qv-wollishofen.html"), FIXTURES)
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
        assert result.document["titel"]["de"]
