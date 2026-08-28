from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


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
