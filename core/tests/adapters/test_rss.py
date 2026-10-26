from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _src(adapter: str, url: str) -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter=adapter,
        url=url,
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )


def test_rss_title():
    rows = fetch(_src("rss", "file:feed.rss"), FIXTURES)
    assert rows[0]["title"]
    assert rows[0]["id"]
    assert rows[0]["image"] is None


def test_rss_image_enclosure(tmp_path: Path):
    (tmp_path / "feed.xml").write_text(
        """<?xml version="1.0" encoding="utf-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>tag:example.org,2026:1</id>
            <title>Räbeliechtli</title>
            <published>2026-11-14T18:00:00+01:00</published>
            <link rel="enclosure" href="https://example.org/a.jpg" type="image/jpeg"/>
          </entry>
        </feed>
        """,
        encoding="utf-8",
    )
    rows = fetch(_src("rss", "file:feed.xml"), tmp_path)
    assert rows[0]["image"] == "https://example.org/a.jpg"
