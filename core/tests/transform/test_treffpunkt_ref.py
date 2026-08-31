from chreisplus.transform.treffpunkt_ref import treffpunkt_id_from_url


def test_extracts_gz_slug():
    assert (
        treffpunkt_id_from_url("https://gz-zh.ch/gz-oerlikon/angebote/zumbini/")
        == "tp_gz-oerlikon"
    )


def test_missing_returns_none():
    assert treffpunkt_id_from_url("https://example.org/other/") is None
