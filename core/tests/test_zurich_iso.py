from chreisplus.transform.termine import zurich_iso


def test_naive_local_time_gets_the_zurich_offset():
    assert zurich_iso("2026-12-12 18:30:00") == "2026-12-12T18:30:00+01:00"
    assert zurich_iso("2026-07-01 18:30:00") == "2026-07-01T18:30:00+02:00"


def test_values_with_an_offset_or_unparsable_text_stay():
    assert zurich_iso("2026-12-12T18:30:00+01:00") == "2026-12-12T18:30:00+01:00"
    assert zurich_iso("2026-12-12T17:30:00Z") == "2026-12-12T17:30:00Z"
    assert zurich_iso("bald") == "bald"
