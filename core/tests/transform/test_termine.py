from datetime import date

import pytest

from chreisplus.transform.termine import (
    TerminError,
    apply_occurrences,
    apply_termine,
    termin_liste_daten,
    titel_ohne_termin,
)

TABLE_ONE = (
    "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
)
TABLE_WINTER = (
    "<table><tr><td>Mo.</td><td>12.01.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
)
TABLE_RHYTHM = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>07.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>14.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "</table>"
)
TABLE_MIXED = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mi.</td><td>02.09.2026</td><td>18:00–19:00 Uhr</td></tr>"
    "</table>"
)
TABLE_PARTIALLY_UNPARSEABLE = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>nach Absprache</td><td>nach Absprache</td></tr>"
    "</table>"
)


def test_single_termin_sets_start_ende():
    r = apply_termine(termine_html=TABLE_ONE)
    assert r.wiederholung is None
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende == "2026-08-31T11:15:00+02:00"


def test_winter_one_off_uses_plus_one():
    r = apply_termine(termine_html=TABLE_WINTER)
    assert r.wiederholung is None
    assert r.start == "2026-01-12T10:15:00+01:00"
    assert r.ende == "2026-01-12T11:15:00+01:00"


def test_same_weekday_time_compact_wiederholung():
    r = apply_termine(termine_html=TABLE_RHYTHM)
    assert r.start is None
    assert r.ende is None
    assert r.wiederholung == "montags 10:15–11:15 | 3 Termine"


def test_mixed_termine_summary():
    r = apply_termine(termine_html=TABLE_MIXED)
    assert r.wiederholung is not None
    assert "2" in r.wiederholung
    assert r.start is None


def test_partially_unparseable_table_stays_a_series():
    r = apply_termine(termine_html=TABLE_PARTIALLY_UNPARSEABLE)
    assert r.start is None
    assert r.ende is None
    assert r.wiederholung is not None
    assert r.wiederholung.startswith("mehrere Termine (2)")


def test_nextdate2_naive_gets_zurich_offset():
    r = apply_termine(termine_html=None, nextdate2="2026-08-31T10:15:00")
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende is None
    assert r.wiederholung is None


def test_nextdate2_utc_converts_to_zurich():
    r = apply_termine(termine_html=None, nextdate2="2026-08-31T08:15:00Z")
    assert r.start == "2026-08-31T10:15:00+02:00"


def test_empty_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, nextdate2=None)


def test_karte_datum_summer_one_off():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 31.08.2026 18:00 –19:00 Uhr",
    )
    assert r.wiederholung is None
    assert r.start == "2026-08-31T18:00:00+02:00"
    assert r.ende == "2026-08-31T19:00:00+02:00"


def test_karte_datum_winter_offset():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 12.01.2026 10:15–11:15 Uhr",
    )
    assert r.start == "2026-01-12T10:15:00+01:00"
    assert r.ende == "2026-01-12T11:15:00+01:00"


def test_karte_datum_without_end():
    r = apply_termine(termine_html=None, karte_datum="Di. 1.09.2026 19:30 Uhr")
    assert r.start == "2026-09-01T19:30:00+02:00"
    assert r.ende is None


def test_karte_datum_ignores_weitere_daten_noise():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 31.08.2026\n+ weitere Daten\n18:00 –19:00 Uhr",
    )
    assert r.start == "2026-08-31T18:00:00+02:00"
    assert r.ende == "2026-08-31T19:00:00+02:00"


def test_popover_beats_karte_datum():
    r = apply_termine(
        termine_html=TABLE_ONE,
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende == "2026-08-31T11:15:00+02:00"


def test_series_popover_ignores_karte_datum():
    r = apply_termine(
        termine_html=TABLE_RHYTHM,
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start is None
    assert r.wiederholung == "montags 10:15–11:15 | 3 Termine"


def test_nextdate2_beats_karte_datum():
    r = apply_termine(
        termine_html=None,
        nextdate2="2026-08-31T10:15:00",
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende is None


def test_unparseable_karte_datum_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, karte_datum="nach Absprache")


def test_karte_datum_named_month_with_time():
    r = apply_termine(
        termine_html=None,
        karte_datum="Sonntag, 8. November 2026 um 11:00 Uhr",
    )
    assert r.start == "2026-11-08T11:00:00+01:00"
    assert r.ende is None
    assert r.wiederholung is None


def test_karte_datum_named_range_keeps_each_days_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum="27. Nov. 2026, 17:00 – 23. Dez. 2026, 21:00",
    )
    assert r.start == "2026-11-27T17:00:00+01:00"
    assert r.ende == "2026-12-23T21:00:00+01:00"


def test_karte_datum_same_day_clock_range_stays_one_day():
    r = apply_termine(
        termine_html=None,
        karte_datum="21. Nov. 2026, 13:00 – 17:30",
    )
    assert r.start == "2026-11-21T13:00:00+01:00"
    assert r.ende == "2026-11-21T17:30:00+01:00"


def test_karte_datum_space_between_named_dates_is_not_a_span():
    r = apply_termine(
        termine_html=None,
        karte_datum="05. Juni 2027 25. September 2027",
    )
    assert r.start == "2027-06-05T00:00:00+02:00"
    assert r.ende is None


def test_karte_datum_und_weekday_keeps_the_first_day():
    r = apply_termine(
        termine_html=None,
        karte_datum="Samstag, 14. und Sonntag, 15. November 2026: Design Markt",
    )
    assert r.start == "2026-11-14T00:00:00+01:00"
    assert r.ende == "2026-11-15T00:00:00+01:00"


def test_karte_datum_bis_hour_keeps_the_start():
    r = apply_termine(
        termine_html=None,
        karte_datum="Samstag, 14. November 2026, 12 bis 18 Uhr",
    )
    assert r.start == "2026-11-14T12:00:00+01:00"
    assert r.ende == "2026-11-14T18:00:00+01:00"


def test_karte_datum_numeric_range_keeps_clocks():
    r = apply_termine(
        termine_html=None,
        karte_datum="29.11.2026, 17:00 – 31.12.2026, 21:00",
    )
    assert r.start == "2026-11-29T17:00:00+01:00"
    assert r.ende == "2026-12-31T21:00:00+01:00"


def test_karte_datum_short_year_range_keeps_clocks():
    r = apply_termine(
        termine_html=None,
        karte_datum="30.10.26, 15:00 – 31.10.26, 18:00",
    )
    assert r.start == "2026-10-30T15:00:00+01:00"
    assert r.ende == "2026-10-31T18:00:00+01:00"


def test_karte_datum_named_month_range_borrows_year():
    r = apply_termine(
        termine_html=None,
        karte_datum="26. Oktober bis 21. Dezember 2026",
    )
    assert r.start == "2026-10-26T00:00:00+01:00"
    assert r.ende == "2026-12-21T00:00:00+01:00"
    assert r.wiederholung is None


def test_karte_datum_yearless_abbrev_uses_next_occurrence():
    r = apply_termine(
        termine_html=None,
        karte_datum="SA 31. Okt. 10 Uhr",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-10-31T10:00:00+01:00"
    assert r.ende is None


def test_karte_datum_yearless_abbrev_rolls_after_it_passed():
    r = apply_termine(
        termine_html=None,
        karte_datum="31. Okt. 10 Uhr",
        today=date(2026, 11, 1),
    )
    assert r.start == "2027-10-31T10:00:00+01:00"


def test_karte_datum_unescapes_ndash_before_the_end_time():
    r = apply_termine(
        termine_html=None,
        karte_datum="SA 21. Nov. 14:00&ndash;15:15 Uhr",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-11-21T14:00:00+01:00"
    assert r.ende == "2026-11-21T15:15:00+01:00"


def test_karte_datum_yearless_range_with_en_dash():
    r = apply_termine(
        termine_html=None,
        karte_datum="DO 19. Nov. 19–21",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-11-19T19:00:00+01:00"
    assert r.ende == "2026-11-19T21:00:00+01:00"


def test_karte_datum_numeric_range_is_not_a_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum="29.11.2026 – 31.12.2026",
    )
    assert r.start == "2026-11-29T00:00:00+01:00"
    assert r.ende == "2026-12-31T00:00:00+01:00"


def test_karte_datum_numeric_range_with_daily_hours():
    r = apply_termine(
        termine_html=None,
        karte_datum="05.09.2026 – 05.12.2026 14:00 — 18:00 Uhr",
    )
    assert r.start == "2026-09-05T14:00:00+02:00"
    assert r.ende == "2026-12-05T18:00:00+01:00"


def test_karte_datum_em_dash_time_range():
    r = apply_termine(
        termine_html=None,
        karte_datum="04. November 2026 Zeit: 14:00 — 16:00 Uhr",
    )
    assert r.start == "2026-11-04T14:00:00+01:00"
    assert r.ende == "2026-11-04T16:00:00+01:00"


def test_karte_datum_two_digit_year_keeps_the_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum="30.10.26, 15:00",
    )
    assert r.start == "2026-10-30T15:00:00+01:00"
    assert r.ende is None


def test_karte_datum_short_day_month_uses_year_in_the_text():
    r = apply_termine(
        termine_html=None,
        karte_datum="Do, 5.3. Info-Podium Agenda 2026",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-03-05T00:00:00+01:00"
    assert r.ende is None


def test_karte_datum_day_bis_day_month():
    r = apply_termine(
        termine_html=None,
        karte_datum="Fr/Sa, 3. bis 4. 7. Seefeldfest Agenda 2026",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-07-03T00:00:00+02:00"
    assert r.ende == "2026-07-04T00:00:00+02:00"


def test_karte_datum_heading_year_beats_a_year_in_the_title():
    r = apply_termine(
        termine_html=None,
        karte_datum="Do, 5.3. GV 2025 Agenda 2026",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-03-05T00:00:00+01:00"


def test_karte_datum_keeps_uhr_after_a_word():
    r = apply_termine(
        termine_html=None,
        karte_datum="04. November 2026 Beginn 19 Uhr",
    )
    assert r.start == "2026-11-04T19:00:00+01:00"


def test_karte_datum_ignores_a_number_after_prose():
    r = apply_termine(
        termine_html=None,
        karte_datum="Do, 5.3. Treffen Kreis 6 Agenda 2026",
        today=date(2026, 10, 26),
    )
    assert r.start == "2026-03-05T00:00:00+01:00"
    assert r.ende is None


def test_karte_datum_maer_abbreviation():
    r = apply_termine(
        termine_html=None,
        karte_datum="31. Mär. 10 Uhr",
        today=date(2026, 1, 1),
    )
    assert r.start == "2026-03-31T10:00:00+02:00"


def test_karte_datum_two_digit_year_range():
    r = apply_termine(termine_html=None, karte_datum="30.10.26 – 31.10.26")
    assert r.start == "2026-10-30T00:00:00+01:00"
    assert r.ende == "2026-10-31T00:00:00+01:00"


def test_karte_datum_invalid_clock_is_a_termin_error():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, karte_datum="01.01.2026 31:00")


def test_karte_datum_jeweils_is_wiederholung():
    r = apply_termine(
        termine_html=None,
        karte_datum="Jeweils am ersten Donnerstag des Monats um 12.15",
    )
    assert r.start is None
    assert r.ende is None
    assert r.wiederholung == "Jeweils am ersten Donnerstag des Monats um 12.15"


def test_karte_datum_accepts_dotted_swiss_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum="Donnerstag, 17.09.2026,  19.30-21.30",
    )
    assert r.start == "2026-09-17T19:30:00+02:00"
    assert r.ende == "2026-09-17T21:30:00+02:00"
    assert r.wiederholung is None


def test_karte_datum_accepts_hour_only_range():
    r = apply_termine(
        termine_html=None,
        karte_datum="Samstag, 19.09.2026,  13-19",
    )
    assert r.start == "2026-09-19T13:00:00+02:00"
    assert r.ende == "2026-09-19T19:00:00+02:00"


def test_karte_datum_accepts_mixed_hour_and_dotted_end():
    r = apply_termine(
        termine_html=None,
        karte_datum="Freitag, 06.11.2026,  19-21.15",
    )
    assert r.start == "2026-11-06T19:00:00+01:00"
    assert r.ende == "2026-11-06T21:15:00+01:00"


def test_karte_datum_accepts_bare_hour_without_end():
    r = apply_termine(
        termine_html=None,
        karte_datum="Samstag, 24.10.2026,  19",
    )
    assert r.start == "2026-10-24T19:00:00+02:00"
    assert r.ende is None


def test_karte_datum_date_only_starts_midnight():
    r = apply_termine(
        termine_html=None,
        karte_datum="Donnerstag, 01.10.2026",
    )
    assert r.start == "2026-10-01T00:00:00+02:00"
    assert r.ende is None


def test_karte_datum_overnight_range_rolls_ende_to_next_day():
    r = apply_termine(
        termine_html=None,
        karte_datum="Freitag, 18.09.2026,  18.00-02.00",
    )
    assert r.start == "2026-09-18T18:00:00+02:00"
    assert r.ende == "2026-09-19T02:00:00+02:00"


def test_karte_datum_stated_year_beats_the_roll_forward():
    # "1. August-Feier 2026" is past on 30.11.2026 and stays in 2026.
    r = apply_termine(
        termine_html=None,
        karte_datum="1. August-Feier Die 1. August - Feier 2026 beim GZ am See.",
        today=date(2026, 11, 30),
    )
    assert r.start == "2026-08-01T00:00:00+02:00"


def test_karte_datum_yearless_named_date_still_rolls_forward():
    r = apply_termine(
        termine_html=None,
        karte_datum="1. August-Feier beim GZ am See.",
        today=date(2026, 11, 30),
    )
    assert r.start == "2027-08-01T00:00:00+02:00"


def test_karte_datum_day_bis_day_named_month():
    r = apply_termine(
        termine_html=None,
        karte_datum="14. bis 16. Dezember: Weihnachtssingen in der Kirche Fluntern.",
        today=date(2026, 11, 30),
    )
    assert r.start == "2026-12-14T00:00:00+01:00"
    assert r.ende == "2026-12-16T00:00:00+01:00"
    assert r.wiederholung is None


def test_karte_datum_time_range_with_uhr_after_start():
    r = apply_termine(
        termine_html=None,
        karte_datum="10. Dezember 2026 10.00 Uhr – 10.45 Uhr",
        today=date(2026, 12, 10),
    )
    assert r.start == "2026-12-10T10:00:00+01:00"
    assert r.ende == "2026-12-10T10:45:00+01:00"


def test_karte_datum_day_slash_day_named_month_with_year():
    r = apply_termine(
        termine_html=None,
        karte_datum="16./17. Januar 2027",
        today=date(2026, 12, 10),
    )
    assert r.start == "2027-01-16T00:00:00+01:00"
    assert r.ende == "2027-01-17T00:00:00+01:00"


def test_karte_datum_day_dash_day_named_month_with_year():
    r = apply_termine(
        termine_html=None,
        karte_datum="Der 16. Wiehnachtsmärt findet vom 27. -29. November 2026 statt.",
        today=date(2026, 10, 1),
    )
    assert r.start == "2026-11-27T00:00:00+01:00"
    assert r.ende == "2026-11-29T00:00:00+01:00"


def test_karte_datum_day_range_named_month_keeps_daily_hours():
    r = apply_termine(
        termine_html=None,
        karte_datum="14.–16. Dez. 2026, 10–17 Uhr Adventsausstellung",
    )
    assert r.start == "2026-12-14T10:00:00+01:00"
    assert r.ende == "2026-12-16T17:00:00+01:00"


def test_karte_datum_two_slots_become_a_same_day_series():
    r = apply_termine(
        termine_html=None,
        karte_datum="• DI 12. Jan. 2027 12:15–12:48 Uhr + 17:00–17:33 Uhr | Vortrag",
    )
    assert r.start == "2027-01-12T12:15:00+01:00"
    assert r.ende == "2027-01-12T12:48:00+01:00"
    assert r.wiederholung == "FREQ=MINUTELY;INTERVAL=285;COUNT=2"


def test_karte_datum_two_start_clocks_with_und():
    r = apply_termine(termine_html=None, karte_datum="Sa 5. Dez. 2026 14 und 16 Uhr")
    assert r.start == "2026-12-05T14:00:00+01:00"
    assert r.ende is None
    assert r.wiederholung == "FREQ=MINUTELY;INTERVAL=120;COUNT=2"


def test_karte_datum_unequal_slots_keep_the_first():
    r = apply_termine(
        termine_html=None,
        karte_datum="Sa 5. Dez. 2026 10–12 + 14–17 Uhr Werkstatt",
    )
    assert r.start == "2026-12-05T10:00:00+01:00"
    assert r.ende == "2026-12-05T12:00:00+01:00"
    assert r.wiederholung is None


def test_karte_datum_approximate_end_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mittwoch, 24. Juni 2026, 18.00 – ca. 20.00 Uhr",
    )
    assert r.start == "2026-06-24T18:00:00+02:00"
    assert r.ende == "2026-06-24T20:00:00+02:00"


def test_karte_datum_cut_off_teaser_digit_is_no_clock():
    r = apply_termine(
        termine_html=None,
        karte_datum=(
            "Mittwoch, 16. Dezember 2026 Schräge Weihnachtsgeschichten"
            "Lesung mit Peter Hottinger Baröffnung 1..."
        ),
    )
    assert r.start == "2026-12-16T00:00:00+01:00"
    assert r.ende is None


@pytest.mark.parametrize("teaser", ["Beginn 18.3…", "Beginn 19…", "Beginn 2 ..."])
def test_karte_datum_cut_off_clock_variants(teaser):
    r = apply_termine(termine_html=None, karte_datum=f"16. Dezember 2026 {teaser}")
    assert r.start == "2026-12-16T00:00:00+01:00"


@pytest.mark.parametrize(
    ("teaser", "start"),
    [
        ("Beginn 19:00...", "2026-12-16T19:00:00+01:00"),
        ("Beginn 19.00…", "2026-12-16T19:00:00+01:00"),
        ("18:00–19:30…", "2026-12-16T18:00:00+01:00"),
    ],
)
def test_karte_datum_whole_clock_before_an_ellipsis_counts(teaser, start):
    r = apply_termine(termine_html=None, karte_datum=f"16. Dezember 2026 {teaser}")
    assert r.start == start


def test_karte_datum_clock_before_an_ellipsis_with_uhr_counts():
    r = apply_termine(
        termine_html=None, karte_datum="16. Dezember 2026 Beginn 19 Uhr, danach..."
    )
    assert r.start == "2026-12-16T19:00:00+01:00"


@pytest.mark.parametrize(
    ("raw", "titel"),
    [
        (
            "• DI 12. Jan. 2027 12:15–12:48 Uhr + 17:00–17:33 Uhr  |  Professoren",
            "Professoren",
        ),
        (
            "DO 25. Feb. 19–21 im «Tür &amp; Tor» | Quartier-Austausch.",
            "Quartier-Austausch",
        ),
        ("SA 22. Mai 2027  |  Gartentag 2027", "Gartentag 2027"),
        (
            "14. bis 16. Dezember: Weihnachtssingen der Schule Fluntern.",
            "Weihnachtssingen der Schule Fluntern",
        ),
        (
            "Do, 5.3. Info-Podium, Hilfe Hausverkauf [mehr]",
            "Info-Podium, Hilfe Hausverkauf",
        ),
        ("Fr/Sa, 3. bis 4. 7. Seefeldfest [mehr]", "Seefeldfest"),
        ("So. 27.9. slowUp Zürichsee [mehr]", "slowUp Zürichsee"),
        (
            "Fr, 1.8. 1. Augustfeier im Kluspark",
            "1. Augustfeier im Kluspark",
        ),
        (
            "Donnerstag, 26. November 2026, 17 Uhr: Apéritif au Rösli-Bar",
            "Apéritif au Rösli-Bar",
        ),
        ("Mo 7. 12. 2026, 19.30 Uhr – Vortrag", "Vortrag"),
    ],
)
def test_titel_ohne_termin_cuts_the_leading_date(raw, titel):
    assert titel_ohne_termin(raw) == titel


@pytest.mark.parametrize(
    "raw",
    [
        "1. August-Feier",
        "18ni-Fest",
        "33 Minuten Medizingeschichte",
        "Anmeldung",
        "Mitgliederversammlung",
        "12. Dezember",
    ],
)
def test_titel_ohne_termin_keeps_a_title_without_a_leading_date(raw):
    assert titel_ohne_termin(raw) == raw


def test_one_occurrence_sets_zurich_offset():
    result = apply_occurrences(
        [
            {
                "start": "2026-09-23T15:00:00",
                "ende": "2026-09-23T16:00:00",
            }
        ]
    )
    assert result.start == "2026-09-23T15:00:00+02:00"
    assert result.ende == "2026-09-23T16:00:00+02:00"
    assert result.wiederholung is None


def test_same_weekday_clock_compact_wiederholung():
    result = apply_occurrences(
        [
            {
                "start": "2026-09-23T15:00:00",
                "ende": "2026-09-23T16:00:00",
            },
            {
                "start": "2026-09-30T15:00:00",
                "ende": "2026-09-30T16:00:00",
            },
        ]
    )
    assert result.start is None
    assert result.ende is None
    assert result.wiederholung == "mittwochs 15:00–16:00 | 2 Termine"


def test_mixed_occurrences_summary():
    result = apply_occurrences(
        [
            {"start": "2026-09-23T15:00:00", "ende": "2026-09-23T16:00:00"},
            {"start": "2026-09-24T10:00:00", "ende": None},
        ]
    )
    assert result.start is None
    assert result.wiederholung == "mehrere Termine (2) | 23.09.2026–24.09.2026"


def test_empty_occurrences_raises():
    with pytest.raises(TerminError, match="no usable dates"):
        apply_occurrences([])


def test_named_date_without_space_after_the_dot():
    result = apply_termine(termine_html=None, karte_datum="3.Dezember 2026")
    assert result.start == "2026-12-03T00:00:00+01:00"


def test_compact_date_attribute_dates_the_clock_after_it():
    result = apply_termine(
        termine_html=None, karte_datum="20261209 17.30\u201318.00\xa0Uhr"
    )
    assert result.start == "2026-12-09T17:30:00+01:00"
    assert result.ende == "2026-12-09T18:00:00+01:00"


def test_compact_date_gives_way_to_a_full_date_after_it():
    result = apply_termine(
        termine_html=None, karte_datum="20270210 10. Februar bis 14. M\u00e4rz 2027"
    )
    assert result.start == "2027-02-10T00:00:00+01:00"
    assert result.ende == "2027-03-14T00:00:00+01:00"


def test_termin_liste_reads_every_date_under_its_year_heading():
    text = "Hauptnavigation 2026 24./31. OKTOBER 14. NOVEMBER 2027 06./13. MÄRZ"

    assert termin_liste_daten(text) == [
        date(2026, 10, 24),
        date(2026, 10, 31),
        date(2026, 11, 14),
        date(2027, 3, 6),
        date(2027, 3, 13),
    ]


def test_termin_liste_without_year_rolls_forward_and_drops_repeats():
    days = termin_liste_daten(
        "14. November 14. November 9. Januar", today=date(2026, 12, 9)
    )

    assert days == [date(2027, 11, 14), date(2027, 1, 9)]


def test_termin_liste_empty_or_without_dates():
    assert termin_liste_daten(None) == []
    assert termin_liste_daten("Termine folgen") == []


def test_termin_liste_reads_numeric_dates_with_year_and_ignores_clocks():
    text = (
        "18.08.2026, 10:00 - 11:00 Uhr 25.08.2026, 10.00 - 11.00 Uhr "
        "18.08.2026, 10:00 - 11:00 Uhr 31.02.2026 01.09.2026"
    )

    assert termin_liste_daten(text) == [
        date(2026, 8, 18),
        date(2026, 8, 25),
        date(2026, 9, 1),
    ]


def test_karte_datum_span_whose_first_date_has_no_year_takes_the_end_year():
    from chreisplus.transform.termine import apply_termine

    same_year = apply_termine(
        termine_html=None, karte_datum="22.10. — 10.12.2026 09.30–11.30 Uhr"
    )
    over_new_year = apply_termine(termine_html=None, karte_datum="20.12. — 10.01.2027")

    assert same_year.start == "2026-10-22T09:30:00+02:00"
    assert same_year.ende == "2026-12-10T11:30:00+01:00"
    assert over_new_year.start == "2026-12-20T00:00:00+01:00"
    assert over_new_year.ende == "2027-01-10T00:00:00+01:00"


def test_karte_datum_span_inside_one_month_runs_forward():
    from chreisplus.transform.termine import apply_termine

    result = apply_termine(termine_html=None, karte_datum="30.12. — 02.12.2027")

    assert result.start == "2026-12-30T00:00:00+01:00"


def test_termin_liste_numeric_date_sets_the_year_for_later_month_names():
    days = termin_liste_daten("18.08.2026 und 3. September", today=date(2026, 12, 9))

    assert days == [date(2026, 8, 18), date(2026, 9, 3)]
