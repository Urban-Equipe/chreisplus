from dataclasses import replace
from pathlib import Path

import pytest
import yaml

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformOutcome, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def test_stolze_huesli_quelle_loads():
    source = load_quelle_file(INSTANCE / "quellen" / "stolze-huesli.yml")

    assert source.id == "stolze-huesli"
    assert source.adapter == "ics"
    assert source.entitaet == "aktivitaet"
    assert source.aktiv is True
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "uid"
    assert source.url == "https://stolze-huesli.ch/events/?ical=1"
    assert source.organisation["name"] == "Stolze Hüsli"
    assert source.organisation["adresse"] == "Ottikerstrasse 51, 8006 Zürich"
    assert source.mapping == {
        "titel": "summary",
        "beschreibung": "description",
        "start": "dtstart",
        "ende": "dtend",
        "weblokalisierung": "url",
        "adresse": "location",
        "bilder": {"path": "_media.bilder"},
    }
    assert source.lizenz == "urheberrecht-vorbehalten"
    # The feed says Europe/Helsinki, but its clock times are Zurich times.
    assert source.zeitzone == "Europe/Zurich"


def _huesli_yml(tmp_path: Path, extra: dict) -> Path:
    raw = yaml.safe_load(
        (INSTANCE / "quellen" / "stolze-huesli.yml").read_text(encoding="utf-8")
    )
    raw.update(extra)
    path = tmp_path / "quelle.yml"
    path.write_text(yaml.safe_dump(raw, allow_unicode=True), encoding="utf-8")
    return path


def test_zeitzone_must_be_a_known_zone(tmp_path):
    path = _huesli_yml(tmp_path, {"zeitzone": "Europe/Nowhere"})
    with pytest.raises(ValueError, match="zeitzone"):
        load_quelle_file(path)


def test_zeitzone_is_ics_only(tmp_path):
    path = _huesli_yml(tmp_path, {"adapter": "rss"})
    with pytest.raises(ValueError, match="zeitzone"):
        load_quelle_file(path)


def test_stolze_huesli_fixture_rows_get_zurich_times(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "stolze-huesli.yml")
    rows = fetch(replace(source, url="file:stolze-huesli.ics"), FIXTURES)
    docs = {}
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs[row["summary"]] = result.document

    jazz = docs["Jazzkonzert mit JTP"]
    assert jazz["start"] == "2026-12-03T19:00:00+01:00"
    assert jazz["ende"] == "2026-12-03T22:00:00+01:00"
    assert docs["Kleine Winterauszeit"]["start"] == "2026-12-19T11:00:00+01:00"
    assert docs["Kleine Winterauszeit"].get("ende") is None
