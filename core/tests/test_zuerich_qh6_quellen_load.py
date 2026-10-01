from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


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
    assert source.mapping == {
        "titel": "title",
        "weblokalisierung": "url",
        "wiederholung": "termine",
    }
    assert source.defaults == {"kategorien": ["treffen"]}
    assert source.lizenz == "urheberrecht-vorbehalten"
    assert "beschreibung" not in source.mapping


def test_qh6_crawl_extracts_listing_rows():
    source = load_quelle_file(INSTANCE / "quellen" / "qh6.yml")
    rows = fetch(replace(source, url="file:qh6-was-laeuft.html"), FIXTURES)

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
