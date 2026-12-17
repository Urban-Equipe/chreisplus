from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformOutcome, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def test_qh6_quelle_loads():
    source = load_quelle_file(INSTANCE / "quellen" / "qh6.yml")

    assert source.id == "qh6"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.aktiv is True
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "url"
    assert source.url == "https://qh6.ch/was-laeuft-im-quartierhaus/"
    assert source.organisation["name"] == "Quartierhaus Kreis 6"
    assert source.organisation["website"] == "https://qh6.ch/"
    assert source.organisation["adresse"] == "Langmauerstrasse 7, 8006 Zürich"
    assert source.item_selector == "#veranstaltungen tbody tr"
    assert source.selectors == {
        "title": "td:first-child a",
        "url": "td:first-child a::attr(href)",
        "termine": "td:nth-child(2)",
    }
    assert source.mapping["titel"] == "title"
    assert source.mapping["wiederholung"] == "termine"
    # the venue is the organisation's own address, named once
    assert source.mapping["adresse"] == {
        "join": [{"const": "Quartierhaus Kreis 6"}, "_organisation.adresse"],
        "separator": ", ",
    }
    assert source.mapping["treffpunkt_id"] == {
        "const": "tp_quartierhaus-kreis-6-e1810c8f"
    }
    # text and audience come from the course page
    assert source.mapping["beschreibung"] == {
        "path": "detail",
        "transform": "html_text",
    }
    assert source.mapping["zielgruppen"] == {"list": ["zielgruppe", "title"]}
    assert source.defaults == {"kategorien": ["treffen"]}
    assert source.lizenz == "urheberrecht-vorbehalten"


def test_qh6_crawl_extracts_listing_rows():
    source = load_quelle_file(INSTANCE / "quellen" / "qh6.yml")
    rows = fetch(replace(source, url="file:qh6-was-laeuft.html", follow=None), FIXTURES)

    assert len(rows) == 17
    titles = [row["title"] for row in rows]
    assert "Achtsamkeitsabende" in titles
    assert "Aquarellmalen" in titles
    assert "Pilates mit und ohne Kinderbetreuung" in titles
    sing = next(row for row in rows if row["title"] and "Sing6" in row["title"])
    assert sing["url"] == "https://qh6.ch/veranstaltung/offenes-singen-sing6/"
    assert sing["termine"] == "Dienstag, 18.30 – 20 Uhr"
    pilates = next(row for row in rows if row["title"] == "Mittagspilates – Powerpause")
    assert pilates["termine"] == "Donnerstags, 12.15 bis 13.15 Uhr"
    ferienkurs = next(
        row for row in rows if row["title"] and "Torten verzieren" in row["title"]
    )
    assert ferienkurs["termine"] is None
    assert all(
        row["url"] and row["url"].startswith("https://qh6.ch/veranstaltung/")
        for row in rows
    )


def test_qh6_courses_take_place_at_the_quartierhaus():
    source = load_quelle_file(INSTANCE / "quellen" / "qh6.yml")
    treffpunkt_id = source.mapping["treffpunkt_id"]["const"]
    # The city's Quartiertreff record for the Quartierhaus; instance data is
    # not checked in, so the id is pinned here rather than looked up.
    assert treffpunkt_id == "tp_quartierhaus-kreis-6-e1810c8f"

    rows = fetch(replace(source, url="file:qh6-was-laeuft.html", follow=None), FIXTURES)
    sing = next(row for row in rows if row["title"] and "Sing6" in row["title"])
    result = transform_record(sing, source, INSTANCE, now_iso=NOW)

    assert isinstance(result, TransformOutcome), result
    assert result.document["treffpunkt_id"] == "tp_quartierhaus-kreis-6-e1810c8f"
    assert result.document["adresse"] == (
        "Quartierhaus Kreis 6, Langmauerstrasse 7, 8006 Zürich"
    )


def test_qh6_audience_from_the_course_tags_and_the_title():
    source = load_quelle_file(INSTANCE / "quellen" / "qh6.yml")
    rows = fetch(replace(source, url="file:qh6-was-laeuft.html", follow=None), FIXTURES)
    by_title = {row["title"]: row for row in rows}

    def zielgruppen(row):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome)
        return result.document.get("zielgruppen")

    # the tags come from the course page; here, as the follow would add them
    tagged = {**by_title["Achtsamkeitsabende"], "zielgruppe": "Eltern,Erwachsene"}
    assert zielgruppen(tagged) == ["familien", "erwachsene"]
    assert zielgruppen(by_title["Senioren-Zmittag"]) == ["senioren"]
    assert zielgruppen(by_title["Nähcamps für Kids von 8 – 14 Jahren"]) == ["kinder"]
    assert zielgruppen(by_title["Aquarellmalen"]) is None
