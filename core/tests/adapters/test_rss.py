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
