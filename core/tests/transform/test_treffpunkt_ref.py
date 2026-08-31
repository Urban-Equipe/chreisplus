from chreisplus.transform.treffpunkt_ref import (
    gz_slug_from_url,
    treffpunkt_id_from_url,
)


def test_extracts_gz_slug():
    assert (
        treffpunkt_id_from_url("https://gz-zh.ch/gz-oerlikon/angebote/zumbini/")
        == "tp_gz-oerlikon"
    )


def test_missing_returns_none():
    assert treffpunkt_id_from_url("https://example.org/other/") is None


def test_extracts_gz_slug_without_treffpunkt_prefix():
    assert (
        gz_slug_from_url("https://gz-zh.ch/gz-oerlikon/angebote/zumbini/")
        == "gz-oerlikon"
    )
    assert gz_slug_from_url(None) is None
    assert gz_slug_from_url("https://example.org/other/") is None
