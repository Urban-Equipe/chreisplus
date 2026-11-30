from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformOutcome, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def _source():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-oberstrass.yml")
    return replace(source, url="file:qv-oberstrass.html")


def test_qv_oberstrass_reads_place_hours_and_event_picture():
    rows = fetch(_source(), FIXTURES)

    assert [row["title"] for row in rows][1] == "Kirchturmbeleuchtung"
    blasen, kirchturm = rows
    assert blasen["ort"] == "Letzistrasse 2, CH-8006 Zürich"
    assert blasen["zeit"] == "14:00 — 18:00 Uhr"
    assert blasen["image"] == (
        "https://www.qvo.ch/wp-content/uploads/2026/08/glauser-flyer-header-2560x1280.jpg"
    )
    # no Zeit line, and only the generic Quartierverein header as picture
    assert kirchturm["ort"] == "Kirche Oberstrass"
    assert kirchturm["zeit"] is None
    assert kirchturm["image"] is None


def test_qv_oberstrass_documents_get_address_and_daily_hours():
    source = _source()
    rows = fetch(source, FIXTURES)

    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs.append(result.document)

    blasen, kirchturm = docs
    assert blasen["adresse"] == "Letzistrasse 2, CH-8006 Zürich"
    assert blasen["start"] == "2026-09-05T14:00:00+02:00"
    assert blasen["ende"] == "2026-12-05T18:00:00+01:00"
    assert "Galerie Litar" in blasen["beschreibung"]["de"]
    assert kirchturm["adresse"] == "Kirche Oberstrass"
    assert kirchturm["start"] == "2026-11-29T00:00:00+01:00"
    assert kirchturm["ende"] == "2026-12-31T00:00:00+01:00"
