"""Höngg associations, shops and clubs: one source each, parsed offline."""

from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def _documents(quelle: str, fixture: str) -> list[dict]:
    source = load_quelle_file(INSTANCE / "quellen" / quelle)
    source = replace(source, url=f"file:hoengg-a/{fixture}")
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    assert len({doc["id"] for doc in documents}) == len(documents)
    return documents


def test_hoengger_reads_one_tile_per_date():
    docs = _documents("hoengger-veranstaltungen.yml", "hoengger-veranstaltungen.html")

    assert [d["titel"]["de"] for d in docs][:2] == [
        "Indoorspielplatz",
        "Geschichten aus dem Koffer (im GZ)",
    ]
    assert docs[0]["start"] == "2026-12-10T09:30:00+01:00"
    assert "Limmattalstrasse 214" in docs[0]["adresse"]
    tagged = {d["titel"]["de"]: d.get("zielgruppen") for d in docs}
    assert ["kinder", "jugendliche"] in tagged.values()
    assert None in tagged.values()


def test_nvv_reads_the_events_calendar_json():
    docs = _documents("nvv-hoengg.yml", "nvv-hoengg.json")

    assert len(docs) == 3
    assert docs[0]["start"].startswith("2026-12-12T18:30")
    assert docs[0]["weblokalisierung"].startswith("https://nvvhoengg.ch/event/")


def test_vvhoengg_reads_the_event_table():
    docs = _documents("vvhoengg-kalender.yml", "vvhoengg-kalender.html")

    assert docs
    assert all(d["start"].startswith("2027-") for d in docs)


def test_quartierhof_reads_the_featured_events():
    docs = _documents("quartierhof-hoengg.yml", "quartierhof-hoengg.html")

    assert [d["titel"]["de"] for d in docs][:2] == [
        "Grittibänz selber formen & backen",
        "Hofversammlung",
    ]
    assert docs[0]["start"] == "2026-12-05T14:00:00+01:00"


def test_kiwanis_keeps_only_cards_with_a_date():
    docs = _documents("kiwanis-hoengg.yml", "kiwanis-hoengg.html")

    assert [d["titel"]["de"] for d in docs] == ["Fischknusperli 2027"]
    assert docs[0]["start"].startswith("2027-06-12")
    assert "Kappenbühlstrasse 60" in docs[0]["adresse"]


def _manual(quelle: str) -> list[dict]:
    source = load_quelle_file(INSTANCE / "quellen" / quelle)
    documents = []
    for row in fetch(source, FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    return documents


def test_hauserstiftung_lists_dinners_and_weekly_courses():
    docs = _manual("hauserstiftung-hoengg.yml")

    assert len(docs) == 6
    assert {d.get("wiederholung") for d in docs} >= {"FREQ=WEEKLY;BYDAY=MO"}
    tagged = {d["titel"]["de"]: d.get("zielgruppen") for d in docs}
    assert tagged["Senioren-Yoga mit Andri Sigg"] == ["senioren"]
    assert tagged["Turnen mit Annabeth Juchli"] is None


def test_tierpark_and_ressourcen_load():
    assert _manual("tierpark-waidberg.yml")[0]["titel"]["de"] == "Tierpark Waidberg"
    assert len(_manual("hoengg-a-ressourcen.yml")) == 3


def test_hoengger_audience_from_the_tags_and_the_title():
    source = load_quelle_file(INSTANCE / "quellen" / "hoengger-veranstaltungen.yml")
    assert source.mapping["zielgruppen"] == {"list": ["tags", "title"]}
    docs = _documents("hoengger-veranstaltungen.yml", "hoengger-veranstaltungen.html")
    by_title = {d["titel"]["de"]: d for d in docs}
    assert by_title["Indoorspielplatz"]["zielgruppen"] == ["kinder", "jugendliche"]
    assert "zielgruppen" not in by_title["Höngger Adventsapéro"]

    def zielgruppen(tags, title):
        row = {
            "id": title,
            "title": title,
            "tags": tags,
            "karte_datum": "Do. 10. Dezember 2026",
        }
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        return result.document.get("zielgruppen")

    assert zielgruppen("Gemeinschaft", "Turnen 60plus") == ["senioren"]
    assert zielgruppen("Fest", "FamilienTag im Winter") == ["familien"]


def test_nvv_categories_come_from_the_event_categories():
    source = load_quelle_file(INSTANCE / "quellen" / "nvv-hoengg.yml")
    assert source.mapping["kategorien"] == "categories[].name"
    docs = _documents("nvv-hoengg.yml", "nvv-hoengg.json")
    assert [d["kategorien"] for d in docs] == [["lernen"], ["lernen"], ["lernen"]]
    assert source.kategorien_mapping["Vereins-Reise"] == ["treffen"]
