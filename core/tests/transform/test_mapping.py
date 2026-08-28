from chreisplus.register.models import Source
from chreisplus.transform.mapping import get_by_dotted_path, map_record


def test_dotted_path():
    assert get_by_dotted_path({"location": {"address": "A"}}, "location.address") == "A"
    assert get_by_dotted_path({}, "uid") is None


def test_map_record_applies_mapping():
    source = Source(
        id="s",
        name="S",
        organisation={"id": "og_s", "name": "S"},
        adapter="rss",
        url="https://example.org/feed",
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
    out = map_record({"summary": "X", "uid": "1"}, source)
    assert out["titel"] == "X"
    assert out["source"] == "s"
    assert out["lizenz"] == "cc0"
