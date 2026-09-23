import json
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.adapters.rest import fetch as rest_fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _source(**overrides) -> Source:
    data = dict(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="rest",
        url="file:treffpunkte.json",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="path",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        public_url="https://www.example.org/kalender.html",
    )
    data.update(overrides)
    return Source(**data)


def test_rest_treffpunkt_id():
    src = Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="rest",
        url="file:treffpunkte.json",
        frequenz="taeglich",
        entitaet="treffpunkt",
        external_id_path="id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    rows = fetch(src, FIXTURES)
    assert rows[0]["id"] == "park-1"
    assert rows[0]["title"] == "Spielplatz Test"


def test_rest_records_path_reads_object_results():
    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
    )
    rows = fetch(src, FIXTURES)
    assert len(rows) == 1
    assert rows[0]["heading"] == "Alpha"


def test_rest_array_without_records_path_still_works():
    rows = fetch(_source(url="file:treffpunkte.json"), FIXTURES)
    assert rows[0]["id"] == "park-1"


def test_rest_truncation_raises(tmp_path: Path):
    payload = {
        "results": [{"heading": "A"}],
        "meta": {"total": 3},
        "error": False,
    }
    (tmp_path / "cut.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _source(url="file:cut.json", records_path="results")
    with pytest.raises(ValueError, match="truncated"):
        rest_fetch(src, tmp_path)


def test_rest_error_flag_raises(tmp_path: Path):
    (tmp_path / "err.json").write_text(
        json.dumps({"results": [], "error": True}), encoding="utf-8"
    )
    src = _source(url="file:err.json", records_path="results")
    with pytest.raises(ValueError, match="error"):
        rest_fetch(src, tmp_path)
