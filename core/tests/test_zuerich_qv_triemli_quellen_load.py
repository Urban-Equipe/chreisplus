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
NOW = "2026-10-26T15:00:00+01:00"


def test_qv_triemli_ics_fetches_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-triemli.yml")

    assert source.id == "qv-triemli"
    assert source.adapter == "ics"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Triemli"
    assert source.url == "https://www.quartierverein-triemli.ch/events.ics"

    rows = fetch(replace(source, url="file:qv-triemli.ics"), FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["summary"]
        assert row["dtstart"]
        assert row["url"]
        assert "/events/" in row["url"]


def test_qv_triemli_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-triemli.yml")
    rows = fetch(replace(source, url="file:qv-triemli.ics"), FIXTURES)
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


def test_qv_triemli_zero_length_events_have_no_end(tmp_path):
    # The WordPress plugin writes DTEND = DTSTART when no end time is set.
    source = load_quelle_file(INSTANCE / "quellen" / "qv-triemli.yml")
    rows = fetch(replace(source, url="file:qv-triemli.ics"), FIXTURES)
    by_start = {row["dtstart"]: row for row in rows}

    zero = by_start["2026-10-30T18:30:00+01:00"]
    assert "dtend" not in zero
    result = transform_record(zero, source, INSTANCE, now_iso=NOW)
    assert isinstance(result, TransformOutcome)
    assert result.document["start"] == "2026-10-30T18:30:00+01:00"
    assert result.document.get("ende") is None

    timed = by_start["2026-11-21T14:00:00+01:00"]
    assert timed["dtend"] == "2026-11-21T17:00:00+01:00"
