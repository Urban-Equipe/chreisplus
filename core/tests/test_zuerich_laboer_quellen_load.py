from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.media.local_fotos import overlay_local_fotos
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-27T12:00:00+01:00"


def test_laboer_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "laboer.yml")

    assert source.id == "laboer"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Labör"
    assert source.url == "https://www.laboer.ch/programm"
    assert source.selectors is not None
    assert "::texts(" in source.selectors["zeit"]

    rows = fetch(replace(source, url="file:laboer-programm.html"), FIXTURES)

    assert [row["title"] for row in rows] == [
        "Töpfern",
        "Kerzenziehen aus Bienenwachs",
    ]
    assert rows[0]["karte_datum"] == "28.11."
    assert rows[0]["zeit"] == "11:00-15:00"
    assert rows[1]["zeit"] == "14:00-17:00"
    assert rows[0]["tags"] == "#gestalten,#selbermachen"
    assert len({row["id"] for row in rows}) == 2
    assert "Ton, Hände, Werkzeug." in rows[0]["detail"]
    assert rows[0]["image"] == "https://cdn.example/toepfern.jpg"

    starts = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        starts.append(result.document["start"])
        assert result.document["adresse"] == "Affolternstrasse 76, 8050 Zürich"
        assert result.document["treffpunkt_id"] == "tp_laboer"
        assert result.document["weblokalisierung"] == "https://www.laboer.ch/programm"
    assert "-11-28T11:00:00" in starts[0]
    assert "-01-06T14:00:00" in starts[1]
    assert starts[0].endswith("+01:00")
    first = transform_record(rows[0], source, INSTANCE, now_iso=NOW)
    assert not isinstance(first, TransformError)
    assert first.document["kategorien"] == ["machen"]
    assert first.document["beschreibung"]["de"].startswith("mit Töpfergruppe vom Labör")
    second = transform_record(rows[1], source, INSTANCE, now_iso=NOW)
    assert not isinstance(second, TransformError)
    assert second.document["kategorien"] == ["spielen", "treffen"]
    # the #Kinder tag is the audience too
    assert second.document["zielgruppen"] == ["kinder"]
    assert "zielgruppen" not in first.document
    assert "-01-06T17:00:00" in second.document["ende"]


def test_laboer_treffpunkt_credits_verein_photo(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "laboer-treffpunkt.yml")

    assert source.entitaet == "treffpunkt"
    assert source.fotos is not None
    assert source.fotos.herkunft == "quelle"
    assert source.fotos.urheber == "Verein Labör"
    assert source.fotos.quelle_url == "https://www.laboer.ch"
    assert source.fotos.dateien["laboer"].endswith("assets/laboer.jpg")

    rows = fetch(source, FIXTURES)
    overlay_local_fotos(rows, source, tmp_path, None)
    result = transform_record(rows[0], source, INSTANCE, now_iso=NOW)

    assert not isinstance(result, TransformError), result.message
    assert result.document["id"] == "tp_laboer"
    assert result.document["adresse"] == "Affolternstrasse 76, 8050 Zürich"
    bild = result.document["bilder"][0]
    assert bild["bild_urheber"] == "Verein Labör"
    assert bild["bild_quelle_url"] == "https://www.laboer.ch"
    assert bild["bild_herkunft"] == "quelle"
    assert bild["bild_lizenz"] == "urheberrecht-vorbehalten"
