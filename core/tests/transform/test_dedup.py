from chreisplus.transform.dedup import (
    MATCH_RADIUS_M,
    haversine_m,
    name_tokens,
    names_match,
    places_match,
    times_match,
)


def test_helen_keller_hyphen_vs_spaces_match():
    a = "Spielplatz Helen-Keller-Strasse"
    b = "Spielplatz Helen Keller Strasse"
    assert name_tokens(a) == frozenset({"helen", "keller", "str"})
    assert names_match(a, b) is True


def test_bare_spielplatz_does_not_match():
    assert name_tokens("Spielplatz") == frozenset()
    assert names_match("Spielplatz", "Spielplatz") is False


def test_umlaut_and_strasse_fold():
    assert names_match("Park am Irchel", "Park am Irchel") is True
    assert name_tokens("Quartiertreff Wipkingen") == frozenset({"wipkingen"})


def test_haversine_forty_metres_is_within_radius():
    assert haversine_m(47.38, 8.54, 47.38, 8.5405) < MATCH_RADIUS_M


def test_haversine_five_hundred_metres_is_outside_radius():
    assert haversine_m(47.38, 8.54, 47.38, 8.547) > MATCH_RADIUS_M


def test_places_match_treffpunkt_coords():
    a = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.54}
    near = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.5405}
    far = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.547}
    assert places_match(a, near) is True
    assert places_match(a, far) is False


def test_places_match_ressource_same_treffpunkt_id():
    a = {"entitaet": "ressource", "treffpunkt_id": "tp_a", "lat": None, "lon": None}
    b = {"entitaet": "ressource", "treffpunkt_id": "tp_a", "lat": None, "lon": None}
    c = {"entitaet": "ressource", "treffpunkt_id": "tp_b", "lat": None, "lon": None}
    assert places_match(a, b) is True
    assert places_match(a, c) is False


def test_times_match_same_rrule():
    a = {"wiederholung": "FREQ=WEEKLY;BYDAY=WE", "start": "2026-08-12T18:00:00+02:00"}
    b = {"wiederholung": "BYDAY=WE;FREQ=WEEKLY", "start": "2026-08-19T18:00:00+02:00"}
    assert times_match(a, b) is True


def test_times_match_different_weekdays_do_not():
    a = {"start": "2026-08-11T18:00:00+02:00"}  # Tuesday
    b = {"start": "2026-08-13T18:00:00+02:00"}  # Thursday
    assert times_match(a, b) is False


def test_times_match_overlapping_intervals():
    a = {
        "start": "2026-08-12T18:00:00+02:00",
        "ende": "2026-08-12T20:00:00+02:00",
    }
    b = {
        "start": "2026-08-12T19:00:00+02:00",
        "ende": "2026-08-12T21:00:00+02:00",
    }
    assert times_match(a, b) is True


def test_times_match_mixed_dated_rrule_within_30_minutes():
    dated = {"start": "2026-08-12T18:00:00+02:00"}  # Wednesday
    rrule = {
        "wiederholung": "FREQ=WEEKLY;BYDAY=WE",
        "start": "2026-08-12T18:25:00+02:00",
    }
    assert times_match(dated, rrule) is True
    assert times_match(rrule, dated) is True


def test_times_match_mixed_dated_rrule_31_minutes_apart():
    dated = {"start": "2026-08-12T18:00:00+02:00"}
    rrule = {
        "wiederholung": "FREQ=WEEKLY;BYDAY=WE",
        "start": "2026-08-12T18:31:00+02:00",
    }
    assert times_match(dated, rrule) is False


def test_times_match_mixed_dated_rrule_no_byday():
    dated = {"start": "2026-08-12T18:00:00+02:00"}
    rrule = {"wiederholung": "FREQ=WEEKLY", "start": "2026-08-12T18:00:00+02:00"}
    assert times_match(dated, rrule) is False


def test_times_match_mixed_dated_rrule_no_rrule_start_weekday_only():
    dated = {"start": "2026-08-12T18:00:00+02:00"}  # Wednesday
    rrule = {"wiederholung": "FREQ=WEEKLY;BYDAY=WE"}
    assert times_match(dated, rrule) is True


def test_times_match_mixed_dated_rrule_wrong_weekday():
    dated = {"start": "2026-08-11T18:00:00+02:00"}  # Tuesday
    rrule = {
        "wiederholung": "FREQ=WEEKLY;BYDAY=WE",
        "start": "2026-08-12T18:00:00+02:00",
    }
    assert times_match(dated, rrule) is False


def test_times_match_mixed_dated_rrule_date_only_start_skips_clock():
    dated = {"start": "2026-08-12T18:00:00+02:00"}  # Wednesday 18:00
    rrule = {"wiederholung": "FREQ=WEEKLY;BYDAY=WE", "start": "2026-08-12"}
    assert times_match(dated, rrule) is True
