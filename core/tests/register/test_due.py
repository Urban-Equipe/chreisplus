from datetime import datetime, timedelta, timezone

from chreisplus.register.due import is_due

NOW = datetime(2026, 8, 28, 12, 0, tzinfo=timezone.utc)


def test_taeglich_due_when_never_run():
    assert is_due("taeglich", None, NOW) is True


def test_taeglich_not_due_within_20h():
    assert is_due("taeglich", NOW - timedelta(hours=19), NOW) is False


def test_taeglich_due_after_20h():
    assert is_due("taeglich", NOW - timedelta(hours=21), NOW) is True


def test_woechentlich_6_days():
    assert is_due("woechentlich", NOW - timedelta(days=5), NOW) is False
    assert is_due("woechentlich", NOW - timedelta(days=7), NOW) is True


def test_monatlich_25_days():
    assert is_due("monatlich", NOW - timedelta(days=24), NOW) is False
    assert is_due("monatlich", NOW - timedelta(days=26), NOW) is True


def test_manuell_never():
    assert is_due("manuell", None, NOW) is False
