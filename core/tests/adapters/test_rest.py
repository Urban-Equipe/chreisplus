import json
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import pytest

from chreisplus.adapters.registry import fetch, fetch_batch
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


def test_zeitraum_appends_query_on_https(monkeypatch):
    captured: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        captured.append(url)
        return json.dumps({"results": [], "meta": {"total": 0}}).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de", "limit": "1000", "q": ""},
        zeitraum={
            "von": "heute",
            "bis": "P3M",
            "param_von": "q_date",
            "param_bis": "q_dateend",
            "format": "%d.%m.%Y",
        },
    )
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    rest_fetch(src, FIXTURES, now=now)
    parsed = urlparse(captured[0])
    assert parsed.scheme == "https"
    query = parse_qs(parsed.query, keep_blank_values=True)
    assert query["q_date"] == ["23.09.2026"]
    assert query["q_dateend"] == ["23.12.2026"]
    assert query["lang"] == ["de"]
    assert query["q"] == [""]


def test_file_url_does_not_append_query():
    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
        params={"limit": "1000"},
        zeitraum={
            "von": "heute",
            "bis": "P3M",
            "param_von": "q_date",
            "param_bis": "q_dateend",
            "format": "%d.%m.%Y",
        },
    )
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    rows = rest_fetch(src, FIXTURES, now=now)
    assert rows[0]["heading"] == "Alpha"


def test_registry_passes_now_to_rest(monkeypatch):
    seen: dict[str, object] = {}

    def fake_fetch(source, fixtures_dir, http=None, now=None):
        seen["now"] = now
        return []

    monkeypatch.setattr("chreisplus.adapters.rest.fetch", fake_fetch)
    now = datetime(2026, 9, 23, 12, 0, tzinfo=ZoneInfo("Europe/Zurich"))
    fetch_batch(_source(records_path="results"), FIXTURES, now=now)
    assert seen["now"] is now
