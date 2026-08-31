from chreisplus.transform.termine import TerminError, apply_termine
import pytest

TABLE_ONE = (
    "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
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


def test_single_termin_sets_start_ende():
    r = apply_termine(termine_html=TABLE_ONE)
    assert r.wiederholung is None
    assert r.start == "2026-08-31T10:15:00"
    assert r.ende == "2026-08-31T11:15:00"


def test_same_weekday_time_compact_wiederholung():
    r = apply_termine(termine_html=TABLE_RHYTHM)
    assert r.start is None
    assert r.wiederholung == "montags 10:15–11:15 · 3 Termine"


def test_mixed_termine_summary():
    r = apply_termine(termine_html=TABLE_MIXED)
    assert r.wiederholung is not None
    assert "2" in r.wiederholung
    assert r.start is None


def test_empty_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, nextdate2=None)
