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


def test_qv_wipkingen_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wipkingen.yml")

    assert source.id == "qv-wipkingen"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Wipkingen"
    assert source.url == "https://wipkingen.net/termine/"
    assert source.pagination is None
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == "td"
    assert "date" not in source.selectors
    assert source.follow is not None
    assert source.follow.url_field == "url"
    assert source.follow.required is False

    rows = fetch(replace(source, url="file:qv-wipkingen.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"] or row["url"]
        assert row["url"] == "file:qv-wipkingen-detail.html"
        assert "Terasse" in row["detail"]
        assert row["adresse"] == "Kirchenturm Guthirt"
        assert row["image"].endswith("DingDongBarAgenda.jpg")
        assert "19:00" in row["zeit"]


def test_qv_wipkingen_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-wipkingen.yml")
    rows = fetch(replace(source, url="file:qv-wipkingen.html"), FIXTURES)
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
    dated = [row for row in rows if row.get("karte_datum")]
    assert dated
    for result in ok:
        assert "T19:00:00" in result.document["start"]
        assert result.document["ende"]
        assert "T23:00:00" in result.document["ende"]
        assert result.document["adresse"] == "Kirchenturm Guthirt"
