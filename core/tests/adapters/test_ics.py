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
