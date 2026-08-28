from chreisplus.transform.normalize import normalize


def test_normalize_wraps_titel():
    out = normalize({"titel": "Hallo", "beschreibung": ""})
    assert out["titel"] == {"de": "Hallo"}
    assert out["beschreibung"] is None
