from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
INSTANCE = Path(__file__).resolve().parents[3] / "instance-zuerich"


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


def _write_ics(tmp_path: Path, *events: str) -> Source:
    body = "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", *events, "END:VCALENDAR", ""])
    (tmp_path / "feed.ics").write_text(body, encoding="utf-8")
    return _ics_source("file:feed.ics")


def test_ics_dtend_equal_to_dtstart_means_no_end(tmp_path):
    src = _write_ics(
        tmp_path,
        "BEGIN:VEVENT\r\nUID:zero\r\nSUMMARY:Chlausfeier\r\n"
        "DTSTART;TZID=Europe/Zurich:20261202T140000\r\n"
        "DTEND;TZID=Europe/Zurich:20261202T140000\r\nEND:VEVENT",
        "BEGIN:VEVENT\r\nUID:timed\r\nSUMMARY:Jass\r\n"
        "DTSTART;TZID=Europe/Zurich:20261121T140000\r\n"
        "DTEND;TZID=Europe/Zurich:20261121T170000\r\nEND:VEVENT",
    )
    by_uid = {row["uid"]: row for row in fetch(src, tmp_path)}
    assert by_uid["zero"]["dtstart"] == "2026-12-02T14:00:00+01:00"
    assert "dtend" not in by_uid["zero"]
    assert by_uid["timed"]["dtend"] == "2026-11-21T17:00:00+01:00"


def test_ics_unescapes_html_entities_in_text_values(tmp_path):
    src = _write_ics(
        tmp_path,
        "BEGIN:VEVENT\r\nUID:amp\r\n"
        "SUMMARY:Grün &amp\\; Fassaden &amp\\;amp\\; mehr\r\n"
        "DESCRIPTION:OJA Kreis 3 &amp\\; 4 &lt\\;3 &#8211\\; R&D\\, "
        "https://x.ch/?s=cl&para=2&copy\r\n"
        "LOCATION:OJA Kreis 9 &amp\\; Hard\\, Segnesstrasse 6\r\n"
        "URL:https://example.org/?a=1&amp;b=2\r\n"
        "DTSTART:20261202T140000Z\r\nEND:VEVENT",
    )
    (row,) = fetch(src, tmp_path)
    assert row["summary"] == "Grün & Fassaden & mehr"
    assert row["description"] == (
        "OJA Kreis 3 & 4 <3 – R&D, https://x.ch/?s=cl&para=2&copy"
    )
    assert row["location"] == "OJA Kreis 9 & Hard, Segnesstrasse 6"
    # URLs are not TEXT values and stay as the feed wrote them.
    assert row["url"] == "https://example.org/?a=1&amp;b=2"


def test_ics_zeitzone_relabels_mislabelled_wall_clock_times():
    src = load_quelle_file(INSTANCE / "quellen" / "stolze-huesli.yml")
    assert src.zeitzone == "Europe/Zurich"
    rows = fetch(replace(src, url="file:stolze-huesli.ics"), FIXTURES)
    by_title = {row["summary"]: row for row in rows}

    jazz = by_title["Jazzkonzert mit JTP"]
    assert jazz["dtstart"] == "2026-12-03T19:00:00+01:00"
    assert jazz["dtend"] == "2026-12-03T22:00:00+01:00"
    # Zero-length event after the relabel: still no end.
    assert by_title["Kleine Winterauszeit"]["dtstart"] == "2026-12-19T11:00:00+01:00"
    assert "dtend" not in by_title["Kleine Winterauszeit"]

    # Without the override the feed's (wrong) Helsinki offset comes through.
    raw = fetch(replace(src, url="file:stolze-huesli.ics", zeitzone=None), FIXTURES)
    assert raw[0]["dtstart"] == "2026-12-03T19:00:00+02:00"


def test_ics_zeitzone_handles_summer_time_and_keeps_utc(tmp_path):
    src = _write_ics(
        tmp_path,
        "BEGIN:VEVENT\r\nUID:summer\r\nSUMMARY:Sommerfest\r\n"
        "DTSTART;TZID=Europe/Helsinki:20260704T180000\r\nEND:VEVENT",
        "BEGIN:VEVENT\r\nUID:floating\r\nSUMMARY:Lokal\r\n"
        "DTSTART:20261204T090000\r\nEND:VEVENT",
        "BEGIN:VEVENT\r\nUID:utc\r\nSUMMARY:UTC\r\n"
        "DTSTART:20261204T090000Z\r\nEND:VEVENT",
        "BEGIN:VEVENT\r\nUID:day\r\nSUMMARY:Ganztags\r\n"
        "DTSTART;VALUE=DATE:20261204\r\nEND:VEVENT",
    )
    src = replace(src, zeitzone="Europe/Zurich")
    by_uid = {row["uid"]: row for row in fetch(src, tmp_path)}
    assert by_uid["summer"]["dtstart"] == "2026-07-04T18:00:00+02:00"
    assert by_uid["floating"]["dtstart"] == "2026-12-04T09:00:00+01:00"
    assert by_uid["utc"]["dtstart"] == "2026-12-04T09:00:00+00:00"
    assert by_uid["day"]["dtstart"] == "2026-12-04"


def test_ics_reads_the_categories_of_one_or_several_properties(tmp_path):
    src = _write_ics(
        tmp_path,
        "BEGIN:VEVENT\r\nUID:one\r\nSUMMARY:Atelier\r\n"
        "DTSTART;TZID=Europe/Zurich:20261220T140000\r\n"
        "CATEGORIES:Familien,Kinder und Jugendliche,Kurs, Kreatives\r\n"
        "CATEGORIES:Kurs\r\nEND:VEVENT",
        "BEGIN:VEVENT\r\nUID:none\r\nSUMMARY:Jass\r\n"
        "DTSTART;TZID=Europe/Zurich:20261221T140000\r\nEND:VEVENT",
    )
    by_uid = {row["uid"]: row for row in fetch(src, tmp_path)}
    assert by_uid["one"]["categories"] == [
        "Familien",
        "Kinder und Jugendliche",
        "Kurs",
        "Kreatives",
    ]
    assert "categories" not in by_uid["none"]
