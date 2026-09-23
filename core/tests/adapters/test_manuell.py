from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source


def _src(records: tuple[dict, ...]) -> Source:
    return Source(
        id="hand",
        name="hand",
        organisation={"name": "Org", "website": "https://example.org"},
        adapter="manuell",
        url="https://example.org/",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="id",
        mapping={"titel": "titel"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        records=records,
    )


def test_fetch_returns_records():
    source = _src(({"id": "one", "titel": "One"},))
    rows = fetch(source, Path("/tmp"))
    assert rows == [{"id": "one", "titel": "One"}]


def test_fetch_does_not_mutate_source_records():
    source = _src(({"id": "one", "titel": "One"},))
    rows = fetch(source, Path("/tmp"))
    rows[0]["titel"] = "Changed"
    rows.append({"id": "two"})
    assert source.records == ({"id": "one", "titel": "One"},)
