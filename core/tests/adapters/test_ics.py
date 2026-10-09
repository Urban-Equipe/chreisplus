from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def test_ics_parses_uid_and_summary():
    src = Source(
        id="kalender",
        name="Kalender",
        organisation={"name": "Kalender", "website": "https://example.org"},
        adapter="ics",
        url="file:kalender.ics",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={"titel": "summary"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    rows = fetch(src, FIXTURES)
    assert rows[0]["uid"] == "ping-pong-1"
    assert rows[0]["summary"] == "Offenes Ping-Pong"
    assert rows[0]["attach"] == "https://example.org/ping.jpg"
    assert "attach" not in rows[1]


def _ics_source(url: str) -> Source:
    return Source(
        id="kalender",
        name="Kalender",
        organisation={"name": "Kalender", "website": "https://example.org"},
        adapter="ics",
        url=url,
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={"titel": "summary"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )


def test_ics_accepts_rfc5545_hour_24_as_next_midnight():
    rows = fetch(_ics_source("file:hour24.ics"), FIXTURES)
    by_uid = {row["uid"]: row for row in rows}
    assert "keep-me" in by_uid
    assert by_uid["until-midnight"]["dtend"].startswith("2026-09-06T00:00:00")


def test_ics_decidim_meeting_url_yields_id_and_geo():
    rows = fetch(_ics_source("file:mitwirken-calendar.ics"), FIXTURES)
    by_id = {row["id"]: row for row in rows}
    assert set(by_id) == {"1169", "1143", "999"}
    assert by_id["1169"]["lat"] == 47.3885442
    assert by_id["1169"]["lon"] == 8.5196883
    assert "lat" not in by_id["1143"]
