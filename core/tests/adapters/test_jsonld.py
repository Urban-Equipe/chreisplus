from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def test_jsonld_name():
    src = Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="jsonld",
        url="file:events.jsonld",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="@id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    rows = fetch(src, FIXTURES)
    assert rows[0]["name"]
