import json
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import pytest

from chreisplus.adapters.registry import fetch, fetch_batch
from chreisplus.adapters.rest import _merge_rows
from chreisplus.adapters.rest import fetch as rest_fetch
from chreisplus.register.models import SkipRecords, Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _source(**overrides) -> Source:
    data = {
        "id": "s",
        "name": "s",
        "organisation": {"name": "s", "website": "https://example.org"},
        "adapter": "rest",
        "url": "file:treffpunkte.json",
        "frequenz": "taeglich",
        "entitaet": "aktivitaet",
        "external_id_path": "path",
        "mapping": {},
        "kategorien_mapping": None,
        "defaults": None,
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "public_url": "https://www.example.org/kalender.html",
    }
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


def test_rest_json_script_id_reads_json_embedded_in_html():
    src = _source(
        url="file:stadtweit-b/expotranskultur-kalender.html",
        json_script_id="wix-warmup-data",
        records_path=(
            "appsWarmupData.140603ad-af8d-84a5-2c80-a0f60cb47351."
            "widgetcomp-m5sn50cj.events.events"
        ),
    )
    rows = fetch(src, FIXTURES)
    assert rows[0]["title"] == "Reconnect with your Superpowers"


def test_rest_json_script_id_fails_without_the_script_element():
    src = _source(
        url="file:stadtweit-b/kikuka-kalender.html",
        json_script_id="wix-warmup-data",
        records_path="x",
    )
    with pytest.raises(ValueError, match="wix-warmup-data"):
        fetch(src, FIXTURES)


def test_rest_array_without_records_path_still_works():
    rows = fetch(_source(url="file:treffpunkte.json"), FIXTURES)
    assert rows[0]["id"] == "park-1"


def test_rest_array_variants_keep_first_identifier(tmp_path: Path):
    payload = [
        {"identifier": "same", "name": {"de": "First"}},
        {"identifier": "same", "name": {"de": "Second"}},
        {"identifier": "other", "name": {"de": "Other"}},
    ]
    (tmp_path / "poi.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _source(
        url="file:poi.json",
        external_id_path="identifier",
        variants=(
            {"params": {"id": "160"}, "inject": {}},
            {"params": {"id": "72"}, "inject": {}},
        ),
    )
    rows = rest_fetch(src, tmp_path)
    by_id = {row["identifier"]: row for row in rows}
    assert set(by_id) == {"same", "other"}
    assert by_id["same"]["name"]["de"] == "First"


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


def test_rest_pages_until_meta_total(monkeypatch):
    pages = {
        0: {
            "results": [{"heading": "A"}, {"heading": "B"}],
            "meta": {"total": 3},
            "error": False,
        },
        2: {
            "results": [{"heading": "C"}],
            "meta": {"total": 3},
            "error": False,
        },
    }
    captured: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        captured.append(url)
        query = parse_qs(urlparse(url).query, keep_blank_values=True)
        offset = int(query.get("offset", ["0"])[0])
        return json.dumps(pages[offset]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"limit": "2"},
    )
    rows = rest_fetch(src, FIXTURES)
    assert [row["heading"] for row in rows] == ["A", "B", "C"]
    assert len(captured) == 2
    assert "offset=2" in captured[1]


def test_rest_still_raises_when_paging_cannot_cover_total(monkeypatch):
    def fake_get(url, fixtures_dir, http=None):
        query = parse_qs(urlparse(url).query, keep_blank_values=True)
        offset = int(query.get("offset", ["0"])[0])
        if offset:
            return json.dumps(
                {"results": [], "meta": {"total": 3}, "error": False}
            ).encode()
        return json.dumps(
            {
                "results": [{"heading": "A"}],
                "meta": {"total": 3},
                "error": False,
            }
        ).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"limit": "2"},
    )
    with pytest.raises(ValueError, match="truncated"):
        rest_fetch(src, FIXTURES)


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


def test_merge_base_fields_from_earliest_dated_row_when_undated_first():
    merge = {
        "key": "href",
        "strip_query": True,
        "occurrences": {"start": "eventDateStart", "ende": "eventDateEnd"},
    }
    rows = [
        {
            "heading": "Undated heading",
            "href": "/de/serie.html?calentry=undated",
            "eventDateStart": "",
            "image": "/content/dam/wrong.jpg",
        },
        {
            "heading": "Dated heading",
            "href": "/de/serie.html?calentry=1",
            "eventDateStart": "2026-09-23T15:00:00",
            "eventDateEnd": "2026-09-23T16:00:00",
            "image": "/content/dam/right.jpg",
        },
    ]
    merged = _merge_rows(rows, merge, "https://www.example.org/kalender.html")
    assert len(merged) == 1
    row = merged[0]
    assert row["heading"] == "Dated heading"
    assert row["href"] == "https://www.example.org/de/serie.html?calentry=1"
    assert row["image"] == "https://www.example.org/content/dam/right.jpg"
    assert [item["start"] for item in row["occurrences"]] == [
        "2026-09-23T15:00:00",
    ]


def test_variants_merge_by_path_union_rubrik_and_occurrences(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "eventLocation": "(weitere Daten vorhanden) Sackzelg 27, 8047 Zürich",
                    "image": "/content/dam/a.jpg",
                },
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=2",
                    "eventDateStart": "2026-09-30T15:00:00",
                    "eventDateEnd": "2026-09-30T16:00:00",
                    "eventLocation": "(weitere Daten vorhanden) Sackzelg 27, 8047 Zürich",
                    "image": "/content/dam/a.jpg",
                },
                {
                    "heading": "Once",
                    "href": "/de/once.html",
                    "eventDateStart": "2026-09-25T10:00:00",
                    "eventLocation": "(weitere Daten vorhanden)",
                },
            ],
            "meta": {"total": 3},
        },
        "events:category/ausstellung": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "image": "/content/dam/a.jpg",
                }
            ],
            "meta": {"total": 1},
        },
        "events:category/kunst": {
            "results": [
                {
                    "heading": "Serie",
                    "href": "/de/serie.html?calentry=1",
                    "eventDateStart": "2026-09-23T15:00:00",
                    "eventDateEnd": "2026-09-23T16:00:00",
                    "image": "/content/dam/a.jpg",
                }
            ],
            "meta": {"total": 1},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        category = parse_qs(parsed.query).get("q_category", [""])[0]
        return json.dumps(payloads[category]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de"},
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_category": "events:category/ausstellung"},
                "inject": {"rubrik": "Ausstellung"},
            },
            {
                "params": {"q_category": "events:category/kunst"},
                "inject": {"rubrik": "Kunst"},
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {
                "start": "eventDateStart",
                "ende": "eventDateEnd",
            },
            "strip_prefixes": {
                "eventLocation": "(weitere Daten vorhanden)",
            },
        },
    )
    rows = rest_fetch(src, FIXTURES)
    by_path = {row["path"]: row for row in rows}
    assert set(by_path) == {"/de/serie.html", "/de/once.html"}
    serie = by_path["/de/serie.html"]
    assert serie["rubrik"] == ["Ausstellung", "Kunst"]
    assert [item["start"] for item in serie["occurrences"]] == [
        "2026-09-23T15:00:00",
        "2026-09-30T15:00:00",
    ]
    assert serie["href"] == "https://www.example.org/de/serie.html?calentry=1"
    assert serie["image"] == "https://www.example.org/content/dam/a.jpg"
    assert serie["eventLocation"] == "Sackzelg 27, 8047 Zürich"
    once = by_path["/de/once.html"]
    assert "rubrik" not in once
    assert "eventLocation" not in once
    assert len(once["occurrences"]) == 1


def test_drop_variant_excludes_matching_event_paths(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Public talk",
                    "href": "/de/public.html",
                    "eventDateStart": "2026-09-25T10:00:00",
                    "eventDateEnd": "2026-09-25T11:00:00",
                },
                {
                    "heading": "Specialist course",
                    "href": "/de/fach.html?calentry=1",
                    "eventDateStart": "2026-09-26T10:00:00",
                    "eventDateEnd": "2026-09-26T12:00:00",
                },
            ],
            "meta": {"total": 2},
        },
        "events:category/bildung": {
            "results": [
                {
                    "heading": "Specialist course",
                    "href": "/de/fach.html?calentry=1",
                    "eventDateStart": "2026-09-26T10:00:00",
                    "eventDateEnd": "2026-09-26T12:00:00",
                }
            ],
            "meta": {"total": 1},
        },
        "events:audience/fachpersonen": {
            "results": [
                {
                    "heading": "Specialist course",
                    "href": "/de/fach.html?calentry=2",
                    "eventDateStart": "2026-10-03T10:00:00",
                    "eventDateEnd": "2026-10-03T12:00:00",
                },
                {
                    "heading": "Only in the audience query",
                    "href": "/de/only-fach.html",
                    "eventDateStart": "2026-10-04T10:00:00",
                },
            ],
            "meta": {"total": 2},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        if "q_target_groups" in query:
            key = query["q_target_groups"][0]
        else:
            key = query.get("q_category", [""])[0]
        return json.dumps(payloads[key]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de"},
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_category": "events:category/bildung"},
                "inject": {"rubrik": "Bildung"},
            },
            {
                "params": {"q_target_groups": "events:audience/fachpersonen"},
                "inject": {},
                "drop": True,
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {
                "start": "eventDateStart",
                "ende": "eventDateEnd",
            },
        },
    )
    rows = rest_fetch(src, FIXTURES)
    by_path = {row["path"]: row for row in rows}
    assert set(by_path) == {"/de/public.html"}
    assert "rubrik" not in by_path["/de/public.html"]


def test_truncated_drop_variant_fails_the_source(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Public talk",
                    "href": "/de/public.html",
                    "eventDateStart": "2026-09-25T10:00:00",
                }
            ],
            "meta": {"total": 1},
        },
        "events:audience/fachpersonen": {
            "results": [
                {
                    "heading": "Specialist course",
                    "href": "/de/fach.html",
                    "eventDateStart": "2026-09-26T10:00:00",
                }
            ],
            "meta": {"total": 4},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        key = query.get("q_target_groups", query.get("q_category", [""]))[0]
        return json.dumps(payloads[key]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_target_groups": "events:audience/fachpersonen"},
                "drop": True,
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {"start": "eventDateStart", "ende": "eventDateEnd"},
        },
    )
    with pytest.raises(ValueError, match="truncated"):
        rest_fetch(src, FIXTURES)


def test_exempt_variant_keeps_events_that_also_have_another_zielgruppe(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Public talk",
                    "href": "/de/public.html",
                    "eventDateStart": "2026-09-25T10:00:00",
                    "eventDateEnd": "2026-09-25T11:00:00",
                },
                {
                    "heading": "Specialist course",
                    "href": "/de/only-fach.html?calentry=1",
                    "eventDateStart": "2026-09-26T10:00:00",
                    "eventDateEnd": "2026-09-26T12:00:00",
                },
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                    "eventDateEnd": "2026-09-27T20:00:00",
                },
            ],
            "meta": {"total": 3},
        },
        "events:category/kurs": {
            "results": [
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                    "eventDateEnd": "2026-09-27T20:00:00",
                }
            ],
            "meta": {"total": 1},
        },
        "events:audience/fachpersonen": {
            "results": [
                {
                    "heading": "Specialist course",
                    "href": "/de/only-fach.html?calentry=1",
                    "eventDateStart": "2026-09-26T10:00:00",
                },
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                },
            ],
            "meta": {"total": 2},
        },
        "events:audience/erwachsene": {
            "results": [
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-10-01T18:00:00",
                    "eventDateEnd": "2026-10-01T20:00:00",
                },
                {
                    "heading": "Adults only",
                    "href": "/de/adults-only.html",
                    "eventDateStart": "2026-10-02T18:00:00",
                },
            ],
            "meta": {"total": 2},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        if "q_target_groups" in query:
            key = query["q_target_groups"][0]
        else:
            key = query.get("q_category", [""])[0]
        return json.dumps(payloads[key]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de"},
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_category": "events:category/kurs"},
                "inject": {"rubrik": "Kurs"},
            },
            {
                "params": {"q_target_groups": "events:audience/fachpersonen"},
                "drop": True,
            },
            {
                "params": {"q_target_groups": "events:audience/erwachsene"},
                "exempt": True,
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {
                "start": "eventDateStart",
                "ende": "eventDateEnd",
            },
        },
    )
    rows = rest_fetch(src, FIXTURES)
    by_path = {row["path"]: row for row in rows}
    assert set(by_path) == {"/de/public.html", "/de/also-public.html"}
    workshop = by_path["/de/also-public.html"]
    assert workshop["rubrik"] == ["Kurs"]
    assert [item["start"] for item in workshop["occurrences"]] == [
        "2026-09-27T18:00:00",
    ]


def test_exempt_variant_injects_its_audience_into_the_merged_event(monkeypatch):
    def result(heading, href, start):
        return {"heading": heading, "href": href, "eventDateStart": start}

    payloads = {
        "": [
            result("Familienkonzert", "/de/konzert.html", "2026-12-20T15:00:00"),
            result("Familienkonzert", "/de/konzert.html", "2026-12-21T15:00:00"),
            result("Vortrag", "/de/vortrag.html", "2026-12-22T19:00:00"),
        ],
        "events:audience/kinder": [
            result("Familienkonzert", "/de/konzert.html", "2026-12-20T15:00:00"),
        ],
        "events:audience/familien": [
            result("Familienkonzert", "/de/konzert.html", "2026-12-21T15:00:00"),
            result("Nur hier", "/de/nur-hier.html", "2026-12-23T15:00:00"),
        ],
    }

    def fake_get(url, fixtures_dir, http=None):
        query = parse_qs(urlparse(url).query)
        key = query.get("q_target_groups", [""])[0]
        items = payloads[key]
        return json.dumps({"results": items, "meta": {"total": len(items)}}).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        params={"lang": "de"},
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_target_groups": "events:audience/kinder"},
                "inject": {"zielgruppe": "Kinder"},
                "exempt": True,
            },
            {
                "params": {"q_target_groups": "events:audience/familien"},
                "inject": {"zielgruppe": "Familien"},
                "exempt": True,
            },
        ),
        merge={
            "key": "href",
            "occurrences": {"start": "eventDateStart", "ende": "eventDateEnd"},
        },
    )
    by_path = {row["path"]: row for row in rest_fetch(src, FIXTURES)}

    # an exempt variant adds no event of its own, only its audience
    assert set(by_path) == {"/de/konzert.html", "/de/vortrag.html"}
    assert by_path["/de/konzert.html"]["zielgruppe"] == ["Kinder", "Familien"]
    assert len(by_path["/de/konzert.html"]["occurrences"]) == 2
    assert "zielgruppe" not in by_path["/de/vortrag.html"]


def test_truncated_exempt_variant_fails_the_source(monkeypatch):
    payloads = {
        "": {
            "results": [
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                }
            ],
            "meta": {"total": 1},
        },
        "events:audience/fachpersonen": {
            "results": [
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                }
            ],
            "meta": {"total": 1},
        },
        "events:audience/erwachsene": {
            "results": [
                {
                    "heading": "Open workshop",
                    "href": "/de/also-public.html",
                    "eventDateStart": "2026-09-27T18:00:00",
                }
            ],
            "meta": {"total": 5},
        },
    }

    def fake_get(url, fixtures_dir, http=None):
        parsed = urlparse(url)
        query = parse_qs(parsed.query)
        key = query.get("q_target_groups", query.get("q_category", [""]))[0]
        return json.dumps(payloads[key]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/search",
        records_path="results",
        variants=(
            {"params": {}, "inject": {}},
            {
                "params": {"q_target_groups": "events:audience/fachpersonen"},
                "drop": True,
            },
            {
                "params": {"q_target_groups": "events:audience/erwachsene"},
                "exempt": True,
            },
        ),
        merge={
            "key": "href",
            "strip_query": True,
            "occurrences": {"start": "eventDateStart", "ende": "eventDateEnd"},
        },
    )
    with pytest.raises(ValueError, match="truncated"):
        rest_fetch(src, FIXTURES)


def test_rest_page_param_reads_pages_until_next_is_empty(monkeypatch):
    pages = {
        "1": {"next": "https://example.org/e?page=2", "results": [{"id": "a"}]},
        "2": {"next": "https://example.org/e?page=3", "results": [{"id": "b"}]},
        "3": {"next": None, "results": [{"id": "c"}]},
    }
    captured: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        captured.append(url)
        page = parse_qs(urlparse(url).query)["page"][0]
        return json.dumps(pages[page]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/e",
        records_path="results",
        external_id_path="id",
        page_param="page",
        params={"page_size": "1"},
    )
    rows = rest_fetch(src, FIXTURES)
    assert [row["id"] for row in rows] == ["a", "b", "c"]
    assert len(captured) == 3


def test_rest_page_param_reads_total_pages_when_next_is_missing(monkeypatch):
    pages = {
        "1": {
            "total": 3,
            "total_pages": 2,
            "events": [{"id": "a"}, {"id": "b"}],
        },
        "2": {"total": 3, "total_pages": 2, "events": [{"id": "c"}]},
    }
    captured: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        captured.append(url)
        page = parse_qs(urlparse(url).query)["page"][0]
        return json.dumps(pages[page]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/events",
        records_path="events",
        external_id_path="id",
        page_param="page",
        params={"per_page": "2"},
    )
    rows = rest_fetch(src, FIXTURES)
    assert [row["id"] for row in rows] == ["a", "b", "c"]
    assert len(captured) == 2
    assert all("offset=" not in url for url in captured)


def test_rest_skip_records_drops_rows_matching_any_rule(tmp_path: Path):
    (tmp_path / "e.json").write_text(
        json.dumps(
            [
                {"id": "1", "title": "Gottesdienst", "address": {"city": "Zürich"}},
                {"id": "2", "title": "Café", "address": {"city": "Oberengstringen"}},
                {"id": "3", "title": "Café", "address": {"city": "Zürich"}},
            ]
        ),
        encoding="utf-8",
    )
    src = _source(
        url="file:e.json",
        external_id_path="id",
        skip_records=(
            SkipRecords(field="title", pattern="(?i)gottesdienst"),
            SkipRecords(field="address.city", pattern="^Oberengstringen$"),
        ),
    )
    assert [row["id"] for row in rest_fetch(src, tmp_path)] == ["3"]


def test_merge_key_list_separates_series_by_place():
    merge = {
        "key": ["title", "place"],
        "occurrences": {"start": "start", "ende": "ende"},
    }
    rows = [
        {"title": "Singen", "place": "A", "start": "2026-12-01T10:00:00"},
        {"title": "Singen", "place": "B", "start": "2026-12-02T10:00:00"},
        {"title": "Singen", "place": "A", "start": "2026-12-08T10:00:00"},
        {"title": "Singen", "start": "2026-12-09T10:00:00"},
        {"place": "A", "start": "2026-12-10T10:00:00"},
    ]
    merged = _merge_rows(rows, merge, None)
    by_path = {row["path"]: row for row in merged}
    assert sorted(by_path) == ["Singen|", "Singen|A", "Singen|B"]
    assert len(by_path["Singen|A"]["occurrences"]) == 2


def test_rest_listing_follows_site_relative_links_and_skips_records(monkeypatch):
    from chreisplus.adapters import crawl
    from chreisplus.register.models import CrawlFollow, SkipRecords

    requested: list[str] = []

    def get_payload(url, fixtures_dir, http=None):
        requested.append(url)
        return b'<html><meta property="og:description" content="Details"></html>'

    monkeypatch.setattr(crawl, "get_payload", get_payload)
    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
        external_id_path="href",
        skip_records=SkipRecords(field="heading", pattern="^Nothing$"),
        follow=CrawlFollow(
            url_field="href",
            selectors={
                "beschreibung": 'meta[property="og:description"]::attr(content)'
            },
            exclude=(),
            required=True,
        ),
    )

    batch = fetch_batch(src, FIXTURES)

    assert requested == ["https://www.example.org/de/alpha.html"]
    assert batch.records[0]["beschreibung"] == "Details"


def test_rest_skip_records_drops_matching_rows():
    from chreisplus.register.models import SkipRecords

    src = _source(
        url="file:stadt-zuerich-search.json",
        records_path="results",
        skip_records=SkipRecords(field="heading", pattern="^Alpha$"),
    )

    assert fetch(src, FIXTURES) == []


def test_rest_page_param_goes_on_past_an_empty_page_while_next_is_set(monkeypatch):
    pages = {
        "1": {"next": "x", "results": [{"id": "a"}]},
        "2": {"next": "x", "results": []},
        "3": {"next": None, "results": [{"id": "c"}]},
    }

    def fake_get(url, fixtures_dir, http=None):
        return json.dumps(pages[parse_qs(urlparse(url).query)["page"][0]]).encode()

    monkeypatch.setattr("chreisplus.adapters.rest.get_payload", fake_get)
    src = _source(
        url="https://example.org/e",
        records_path="results",
        external_id_path="id",
        page_param="page",
    )
    assert [row["id"] for row in rest_fetch(src, FIXTURES)] == ["a", "c"]
