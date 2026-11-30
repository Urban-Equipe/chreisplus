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


def _offline(source):
    enrichments = tuple(
        replace(item, url="file:qv-riesbach-kultur.html") for item in source.enrichments
    )
    return replace(source, url="file:qv-riesbach.html", enrichments=enrichments)


def test_qv_riesbach_rows_get_dates_from_the_agenda_year():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-riesbach.yml")
    rows = fetch(_offline(source), FIXTURES)

    assert len(rows) == 11
    starts = {}
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        starts[titel_ohne_termin(html_text(row["line"]))] = result.document

    assert starts["Info-Podium, Hilfe Hausverkauf"]["start"] == (
        "2026-03-05T00:00:00+01:00"
    )
    seefeld = starts["Seefeldfest"]
    assert seefeld["start"] == "2026-07-03T00:00:00+02:00"
    assert seefeld["ende"] == "2026-07-04T00:00:00+02:00"


def test_qv_riesbach_full_titles_from_the_agenda_line():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-riesbach.yml")
    rows = fetch(_offline(source), FIXTURES)

    titles = [titel_ohne_termin(html_text(row["line"])) for row in rows]

    assert titles == [
        "Info-Podium, Hilfe Hausverkauf",
        "Exkursion Wehrenbachtobel – Naturlandschaft",
        "Mitgliederversammlung",
        "Führung Getreidemühle Mühlerama & Lesung „Hans-Peter Bärtschi. Rebell und Bewahrer“",
        "Abendspaziergang Wehrenbachtobel: Glühwürmchen und Fledermäuse",
        "Seidenindustrie im Wildbachtobel",
        "Seefeldfest",
        "1. Augustfeier im Kluspark mit Gastredner Res Strehle",
        "Wehrenbach – Fluch und Segen",
        "slowUp Zürichsee",
        "Riesbach stellt sich vor",
    ]


def test_qv_riesbach_reads_tour_hours_from_the_kultur_page():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-riesbach.yml")
    rows = fetch(_offline(source), FIXTURES)

    docs = {}
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs[titel_ohne_termin(html_text(row["line"]))] = result.document

    seide = docs["Seidenindustrie im Wildbachtobel"]
    assert seide["start"] == "2026-06-24T18:00:00+02:00"
    assert seide["ende"] == "2026-06-24T20:00:00+02:00"
    muehle = docs[
        "Führung Getreidemühle Mühlerama & Lesung „Hans-Peter Bärtschi. "
        "Rebell und Bewahrer“"
    ]
    assert muehle["start"] == "2026-04-08T18:30:00+02:00"
    # Entries the Kultur page doesn't detail keep their date-only start.
    assert docs["Seefeldfest"]["start"] == "2026-07-03T00:00:00+02:00"
    assert docs["Mitgliederversammlung"]["start"] == "2026-03-30T00:00:00+02:00"
