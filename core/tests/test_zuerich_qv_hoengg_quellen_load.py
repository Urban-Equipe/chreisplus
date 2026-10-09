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
    assert source.selectors["karte_datum"] == ".EventDateContainer"
    assert "date" not in source.selectors

    rows = fetch(replace(source, url="file:qv-hoengg-anlaesse.html"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert row["url"]
        assert "alle_anlaesse?ID=" in row["url"]


def test_qv_hoengg_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    rows = fetch(replace(source, url="file:qv-hoengg-anlaesse.html"), FIXTURES)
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
        assert result.document["start"]

    first = ok[0].document
    assert first["organisation_id"] is not None
    assert first["organisation_id"] != "og_qv-hoengg"
