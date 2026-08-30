from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _src(**kwargs) -> Source:
    base = dict(
        id="prog",
        name="Prog",
        organisation={"name": "Org", "website": "https://example.org"},
        adapter="crawl",
        url="file:programm.html",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={"titel": "title"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        item_selector="article.grid-item",
        selectors={
            "title": "h2",
            "url": "a::attr(href)",
            "start": "time::attr(datetime)",
            "missing": ".nope",
        },
        pagination=None,
    )
    base.update(kwargs)
    return Source(**base)


def test_extracts_two_items_from_fixture():
    rows = fetch(_src(), FIXTURES)
    assert [r["title"] for r in rows] == ["Open Ping-Pong", "Workshop"]
    assert rows[0]["url"] == "https://example.org/events/ping"
    assert rows[0]["start"] == "2026-08-12T18:00:00+02:00"
    assert rows[0]["missing"] is None


def test_first_match_only(tmp_path: Path):
    html = b"<article class='grid-item'><h2>A</h2><h2>B</h2></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"title": "h2"})
    rows = fetch(src, tmp_path)
    assert rows == [{"title": "A"}]


def test_relative_href_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = b"<article class='grid-item'><a href='/events/a'>x</a></article>"
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(url="http://example.org/list", selectors={"url": "a::attr(href)"})
    rows = fetch(src, tmp_path)
    assert rows[0]["url"] == "http://example.org/events/a"
