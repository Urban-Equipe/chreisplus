from chreisplus.health_log import (
    PreviousLauf,
    decide_mail,
    failure_mail,
    recovery_mail,
)


def test_decide_mail_first_fail_sends_failure():
    assert decide_mail("fail", None) == "failure"


def test_decide_mail_fail_after_ok_sends_failure():
    assert decide_mail("fail", PreviousLauf(health="ok", mail_sent=False)) == "failure"
    assert decide_mail("fail", PreviousLauf(health="warn", mail_sent=False)) == "failure"


def test_decide_mail_repeat_fail_is_silent_when_already_sent():
    assert decide_mail("fail", PreviousLauf(health="fail", mail_sent=True)) is None


def test_decide_mail_retries_when_previous_fail_mail_not_sent():
    assert decide_mail("fail", PreviousLauf(health="fail", mail_sent=False)) == "failure"


def test_decide_mail_recovery_only_from_fail_to_ok():
    assert decide_mail("ok", PreviousLauf(health="fail", mail_sent=True)) == "recovery"
    assert decide_mail("warn", PreviousLauf(health="fail", mail_sent=True)) is None
    assert decide_mail("ok", PreviousLauf(health="warn", mail_sent=False)) is None


def test_decide_mail_warn_never_mails():
    assert decide_mail("warn", None) is None
    assert decide_mail("ok", None) is None


def test_failure_mail_is_plain_text_with_required_lines():
    subject, body = failure_mail(
        source_id="orte",
        source_name="Test Orte",
        status="ok",
        health="fail",
        error_message="item_count_drop: 3 of 8 previous items",
        item_count=3,
        previous_item_count=8,
        source_url="https://example.org/programm",
        last_ok_at="2026-08-28T12:00:00+02:00",
        diagnosis_url="https://atlas.example/de/",
        quellen_url="https://atlas.example/de/quellen/",
    )
    assert subject == "chreisplus: Quelle orte fehlgeschlagen"
    assert "<" not in body
    assert "Test Orte" in body
    assert "source_id: orte" in body
    assert "health: fail" in body
    assert "item_count: 3" in body
    assert "previous_item_count: 8" in body
    assert "https://example.org/programm" in body
    assert "2026-08-28T12:00:00+02:00" in body
    assert "https://atlas.example/de/" in body
    assert "https://atlas.example/de/quellen/" in body


def test_failure_mail_omits_site_links_when_unset():
    subject, body = failure_mail(
        source_id="orte",
        source_name="Test Orte",
        status="failed",
        health="fail",
        error_message=None,
        item_count=0,
        previous_item_count=None,
        source_url=None,
        last_ok_at=None,
        diagnosis_url=None,
        quellen_url=None,
    )
    assert subject == "chreisplus: Quelle orte fehlgeschlagen"
    assert "/de/" not in body


def test_recovery_mail_body():
    subject, body = recovery_mail(
        source_id="orte",
        item_count=8,
        gelaufen_am="2026-09-17T12:00:00+02:00",
    )
    assert subject == "chreisplus: Quelle orte wieder in Ordnung"
    assert "item_count: 8" in body
    assert "2026-09-17T12:00:00+02:00" in body
    assert "<" not in body
