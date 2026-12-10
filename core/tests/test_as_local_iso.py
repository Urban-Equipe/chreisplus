from chreisplus.transform.termine import as_local_iso


def test_naive_time_gets_the_offset_of_the_zone():
    assert (
        as_local_iso("2026-12-12 18:30:00", "Europe/Zurich")
        == "2026-12-12T18:30:00+01:00"
    )
    assert (
        as_local_iso("2026-07-01T18:30:00", "Europe/Zurich")
        == "2026-07-01T18:30:00+02:00"
    )
    assert as_local_iso("2026-07-01 18:30:00", "UTC") == "2026-07-01T18:30:00+00:00"


def test_values_with_an_offset_or_unparsable_text_stay():
    assert (
        as_local_iso("2026-12-12T18:30:00+01:00", "UTC") == "2026-12-12T18:30:00+01:00"
    )
    assert (
        as_local_iso("2026-12-12T17:30:00Z", "Europe/Zurich") == "2026-12-12T17:30:00Z"
    )
    assert as_local_iso("bald", "Europe/Zurich") == "bald"


def test_date_only_values_stay_all_day():
    assert as_local_iso("2026-12-12", "Europe/Zurich") == "2026-12-12"
