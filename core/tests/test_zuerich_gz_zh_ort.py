import json
from pathlib import Path

from chreisplus.adapters.crawl import _extract_page
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import (
    TransformOutcome,
    _elsewhere,
    _treffpunkt_adresse,
    transform_record,
)

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"
URL = "https://gz-zh.ch/gz-wipkingen/angebote/aktzeichnen-3/"


def _transform(ort: str | None) -> dict:
    source = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    raw = {
        "title": "Aktzeichnen",
        "url": URL,
        "sparten": "Werken/Gestalten",
        "karte_datum": "Mi 2.12.2026",
        "ort": ort,
    }
    result = transform_record(raw, source, INSTANCE, now_iso=NOW)
    assert isinstance(result, TransformOutcome), result
    return result.document


def test_gz_detail_page_ort_block_is_read():
    source = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    html = (FIXTURES / "gz-zh-detail-anderer-ort.html").read_bytes()

    rows = _extract_page(
        html, "body", {"ort": source.follow.selectors["ort"]}, page_url=URL
    )

    assert rows[0]["ort"].startswith(
        "Gesundheitszentrum für das Alter Sydefädeli, Hönggerstrasse 119, 8037 Zürich"
    )


def test_gz_offer_at_another_venue_takes_that_address_instead_of_the_gz():
    doc = _transform(
        "Gesundheitszentrum für das Alter Sydefädeli, Hönggerstrasse 119, "
        "8037 Zürich, im Kleinen Saal"
    )

    assert doc["adresse"].startswith("Gesundheitszentrum für das Alter Sydefädeli")
    assert doc.get("treffpunkt_id") is None


def test_gz_offer_in_a_room_of_the_gz_keeps_the_gz_as_treffpunkt():
    doc = _transform("Saal, 1. OG")

    assert doc.get("adresse") is None
    assert doc["treffpunkt_id"] == "tp_gz-wipkingen"


def test_gz_offer_naming_its_own_gz_keeps_the_gz_as_treffpunkt():
    doc = _transform("GZ Wipkingen, Breitensteinstrasse 19a, 8037 Zürich")

    assert doc["treffpunkt_id"] == "tp_gz-wipkingen"


def test_gz_named_in_full_is_still_the_gz():
    assert not _elsewhere(
        "Gemeinschaftszentrum Wipkingen, Saal, 8037 Zürich", "gz-wipkingen"
    )


def test_gz_street_address_without_its_name_is_still_the_gz(tmp_path: Path):
    stored = tmp_path / "data" / "treffpunkte" / "gz-zh-standorte"
    stored.mkdir(parents=True)
    (stored / "tp_gz-heuried.json").write_text(
        json.dumps({"adresse": "Döltschiweg 130 8055 Zürich"}), encoding="utf-8"
    )
    gz_adresse = _treffpunkt_adresse(tmp_path, "tp_gz-heuried")

    assert gz_adresse == "Döltschiweg 130 8055 Zürich"
    assert not _elsewhere(
        "Werkatelier, Döltschiweg 130, 8055 Zürich", "gz-heuried", gz_adresse
    )
    assert _elsewhere("Staffelstrasse 5, 8045 Zürich", "gz-heuried", gz_adresse)
    assert _treffpunkt_adresse(tmp_path, "tp_gz-unbekannt") is None
