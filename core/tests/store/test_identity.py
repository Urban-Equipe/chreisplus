from chreisplus.store.identity import assign_id_and_slug, upsert_key


def test_upsert_key_always_prefixes():
    assert upsert_key("gz", "gz:node/1") == "gz:gz:node/1"


def test_id_stable_for_same_key():
    a = assign_id_and_slug("aktivitaet", "Offenes Ping-Pong", "k:1", None)
    b = assign_id_and_slug("aktivitaet", "Offenes Ping-Pong", "k:1", None)
    assert a == b
    assert a[0].startswith("ak_")
