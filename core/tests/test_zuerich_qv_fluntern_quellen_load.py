from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.mapping import html_text
from chreisplus.transform.pipeline import TransformOutcome, transform_record
from chreisplus.transform.termine import titel_ohne_termin

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def _documents() -> dict[str, dict]:
    source = load_quelle_file(INSTANCE / "quellen" / "qv-fluntern.yml")
    rows = fetch(replace(source, url="file:qv-fluntern.html"), FIXTURES)
    documents = {}
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        if isinstance(result, TransformOutcome):
            documents[titel_ohne_termin(html_text(row["title"]))] = result.document
    return documents


def test_qv_fluntern_crawl_fetches_agenda_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-fluntern.yml")

    assert source.id == "qv-fluntern"
    assert source.adapter == "crawl"
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == "::html"

    rows = fetch(replace(source, url="file:qv-fluntern.html"), FIXTURES)

    titles = [html_text(row["title"]) for row in rows]
    assert len(rows) == 7
    assert titles[0].startswith("14. bis 16. Dezember:")
    assert "Anmeldung" in titles


def test_qv_fluntern_day_span_and_two_slots():
    documents = _documents()

    singen = documents[
        "Weihnachtssingen der Schule Fluntern-Heubeeribüel in der Grossen Kirche Fluntern"
    ]
    assert singen["start"] == "2026-12-14T00:00:00+01:00"
    assert singen["ende"] == "2026-12-17T00:00:00+01:00"

    vortrag = next(
        doc for title, doc in documents.items() if title.startswith("Professoren")
    )
    assert vortrag["start"] == "2027-01-12T12:15:00+01:00"
    assert vortrag["ende"] == "2027-01-12T12:48:00+01:00"
    assert vortrag["wiederholung"] == "FREQ=MINUTELY;INTERVAL=285;COUNT=2"

    austausch = documents["Quartier-Austausch"]
    assert austausch["start"] == "2027-02-25T19:00:00+01:00"
    assert austausch["ende"] == "2027-02-25T21:00:00+01:00"


def test_qv_fluntern_titles_without_the_date_line():
    assert set(_documents()) >= {
        "Neujahrsanlass mit Führung durch die Baustelle des USZ-Neubaus MITTE1|2",
        "Quartier-Austausch",
        "Gartentag 2027",
    }


def test_qv_fluntern_yearless_dates_count_from_the_zurich_day():
    # 23:30 UTC on 14 December is already 15 December in Zürich, so the
    # Weihnachtssingen (from 14 December) has started and moves to next year
    source = load_quelle_file(INSTANCE / "quellen" / "qv-fluntern.yml")
    rows = fetch(replace(source, url="file:qv-fluntern.html"), FIXTURES)
    row = next(r for r in rows if "Weihnachtssingen" in r["title"])
    late = "2026-12-14T23:30:00+00:00"

    result = transform_record(row, source, INSTANCE, now_iso=late)

    assert isinstance(result, TransformOutcome), result
    assert result.document["start"] == "2027-12-14T00:00:00+01:00"
