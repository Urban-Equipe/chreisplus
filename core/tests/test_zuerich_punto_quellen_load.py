import re
from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import HttpImagesMediaConfig
from chreisplus.transform.mapping import map_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_punto_quellen_load():
    treffpunkt = load_quelle_file(
        INSTANCE / "quellen" / "punto-de-encuentro-treffpunkt.yml"
    )
    aktivitaet = load_quelle_file(INSTANCE / "quellen" / "punto-de-encuentro.yml")

    assert treffpunkt.adapter == "manuell"
    assert treffpunkt.entitaet == "treffpunkt"
    assert treffpunkt.records[0]["id"] == "punto"
    assert treffpunkt.mapping["slug"] == {"const": "punto-de-encuentro"}
    assert treffpunkt.geo is not None
    assert treffpunkt.geo.required is True
    assert treffpunkt.bildrechte == "urheberrecht-vorbehalten"
    assert treffpunkt.media is None

    assert aktivitaet.adapter == "crawl"
    assert aktivitaet.entitaet == "aktivitaet"
    assert aktivitaet.exclude == ("input",)
    assert aktivitaet.mapping["treffpunkt_id"] == {"const": "tp_punto-de-encuentro"}
    assert isinstance(aktivitaet.media, HttpImagesMediaConfig)
    assert aktivitaet.media.url_path == "image"
    assert aktivitaet.media.limit == 1
    assert aktivitaet.media.bild_herkunft == "quelle"


def test_punto_agenda_fixture_crawl():
    source = load_quelle_file(INSTANCE / "quellen" / "punto-de-encuentro.yml")
    rows = fetch(replace(source, url="file:punto-de-encuentro-agenda.html"), FIXTURES)

    assert len(rows) >= 2
    ids = {row["id"] for row in rows}
    assert "521" in ids
    assert "495" in ids
    for row in rows:
        assert row["id"].isdigit()
        assert row["title"]
        assert "Copiar" not in row["title"]
        assert re.fullmatch(r"\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}", row["karte_datum"])
    assert any(row.get("image") and "uploads/" in row["image"] for row in rows)
    assert any(row.get("detail") for row in rows)


def test_punto_mapped_titel_has_no_empty_parens():
    source = load_quelle_file(INSTANCE / "quellen" / "punto-de-encuentro.yml")
    rows = fetch(replace(source, url="file:punto-de-encuentro-agenda.html"), FIXTURES)
    mapped = [map_record(row, source) for row in rows]
    for record in mapped:
        assert "()" not in record["titel"]


def test_punto_treffpunkt_manuell_fetch():
    source = load_quelle_file(
        INSTANCE / "quellen" / "punto-de-encuentro-treffpunkt.yml"
    )
    rows = fetch(source, FIXTURES)
    assert rows == [
        {
            "id": "punto",
            "titel": "Punto de Encuentro",
            "adresse": "Josefstrasse 102, 8005 Zürich",
            "website": "https://puntodeencuentro.ch/",
        }
    ]
