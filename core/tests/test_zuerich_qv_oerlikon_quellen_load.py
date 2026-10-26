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


def test_qv_oerlikon_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-oerlikon.yml")

    assert source.id == "qv-oerlikon"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Oerlikon"
    assert source.url == "https://www.qv-oerlikon.ch/events"
    assert source.pagination is None
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == "p.font_8"
    assert "date" not in source.selectors
    assert source.follow is not None
    assert source.follow.url_field == "url"
    assert source.follow.required is False
    assert source.media is not None
    assert source.media.type == "http_images"

    rows = fetch(replace(source, url="file:qv-oerlikon-events.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert row["url"] == "file:qv-oerlikon-detail.html"
        assert "Kreativtisch" in row["detail"]
        assert row["adresse"] == "Otto-Schütz-Weg 9"
        assert row["image"] == "file:qv-oerlikon-bild.jpg"


def test_qv_oerlikon_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-oerlikon.yml")
    rows = fetch(replace(source, url="file:qv-oerlikon-events.html"), FIXTURES)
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
    starts = {result.document["start"] for result in ok}
    assert any(start.startswith("2026-10-30") for start in starts)
    assert any(start.startswith("2026-11-15") for start in starts)
    for result in ok:
        assert result.document["start"]
        assert "Kreativtisch" in result.document["beschreibung"]["de"]
        assert result.document["adresse"] == "Otto-Schütz-Weg 9"
