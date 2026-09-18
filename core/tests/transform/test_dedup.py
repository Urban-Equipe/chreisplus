from chreisplus.transform.dedup import (
    MATCH_RADIUS_M,
    cluster_documents,
    haversine_m,
    merge_documents,
    name_tokens,
    names_match,
    pair_matches,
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


def _tp(eid: str, titel: str, lat: float, lon: float, **over: object) -> dict:
    doc = {
        "id": f"tp_{eid.replace(':', '_')}",
        "external_id": eid,
        "entitaet": "treffpunkt",
        "titel": {"de": titel},
        "lat": lat,
        "lon": lon,
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
    }
    doc.update(over)
    return doc


def test_pair_matches_helen_near_not_far():
    a = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    near = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    far = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.547)
    assert pair_matches(a, near) is True
    assert pair_matches(a, far) is False


def test_cluster_documents_merges_two_and_skips_organisation():
    a = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    b = _tp(
        "src-b:9",
        "Spielplatz Helen Keller Strasse",
        47.38,
        8.5405,
        first_seen="2026-02-01T00:00:00+01:00",
        id="tp_later",
    )
    org = {
        "id": "og_x",
        "external_id": "src-a:src-a",
        "entitaet": "organisation",
        "titel": {"de": "Org"},
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
    }
    clusters = cluster_documents([a, b, org])
    assert len(clusters) == 1
    assert clusters[0].survivor_external_id == "src-a:1"
    assert clusters[0].members == ("src-a:1", "src-b:9")
    assert clusters[0].status == "merged"


def test_cluster_suppressed_manual():
    auto = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    manual = _tp(
        "src-b:9",
        "Spielplatz Helen Keller Strasse",
        47.38,
        8.5405,
        manuell_bearbeitet=True,
    )
    clusters = cluster_documents([auto, manual])
    assert clusters[0].status == "suppressed_manual"


def test_merge_unions_merkmale_and_keeps_one_beschreibung():
    survivor = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    survivor.update(
        {
            "source": "src-a",
            "source_url": "https://a.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Same text"},
            "kategorien": ["spielen"],
            "merkmale": [
                {
                    "gruppe": "ausstattung",
                    "bezeichnung": {"de": "Boden"},
                    "werte": ["sand"],
                }
            ],
        }
    )
    other = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    other.update(
        {
            "source": "src-b",
            "source_url": "https://b.example/ds",
            "lizenz": "cc-by",
            "beschreibung": {"de": "Same text"},
            "kategorien": ["treffen"],
            "merkmale": [
                {
                    "gruppe": "ausstattung",
                    "bezeichnung": {"de": "Boden"},
                    "werte": ["sand", "holz"],
                }
            ],
        }
    )
    merged = merge_documents(survivor, [other])
    assert merged["external_id"] == "src-a:1"
    assert merged["lizenz"] == "cc-by"
    assert merged["beschreibung"] == {"de": "Same text"}
    assert merged["kategorien"] == ["spielen", "treffen"]
    assert merged["merkmale"][0]["werte"] == ["holz", "sand"]
    assert [q["external_id"] for q in merged["quellen"]] == ["src-a:1", "src-b:9"]


def test_merge_concatenates_distinct_beschreibung():
    survivor = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    survivor.update(
        {
            "source": "src-a",
            "source_url": "https://a.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Alpha"},
        }
    )
    other = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    other.update(
        {
            "source": "src-b",
            "source_url": "https://b.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Beta"},
        }
    )
    merged = merge_documents(survivor, [other])
    assert merged["beschreibung"]["de"] == "Alpha\n\nBeta"
