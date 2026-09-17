import json

from chreisplus.health_log import (
    HttpResponse,
    PreviousLauf,
    decide_mail,
    failure_mail,
    log_source_run,
    read_health_log_env,
    recovery_mail,
)
from chreisplus.report import alert, source_report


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


class FakeTransport:
    def __init__(self, responses: list[HttpResponse]) -> None:
        self.responses = list(responses)
        self.calls: list[tuple[str, str, dict, bytes | None]] = []

    def request(self, method, url, headers, body=None):
        self.calls.append((method, url, headers, body))
        if not self.responses:
            raise RuntimeError(f"unexpected {method} {url}")
        return self.responses.pop(0)


def _entry(**kwargs):
    values = dict(
        id="orte",
        status="ok",
        health="fail",
        item_count=0,
        previous_item_count=8,
        errors=[{"message": "adapter timed out"}],
        alerts=[alert("source_failed", "alert")],
    )
    values.update(kwargs)
    return source_report(**values)


def test_read_health_log_env_none_without_token():
    assert read_health_log_env({}) is None
    assert read_health_log_env({"PB_API_TOKEN": "  "}) is None


def test_read_health_log_env_defaults():
    env = read_health_log_env({"PB_API_TOKEN": "tok"})
    assert env is not None
    assert env.pb_url == "http://127.0.0.1:8090"
    assert env.pb_collection == "quellen_laeufe"
    assert env.alert_email == "info@chreisplus.ch"
    assert env.smtp_ready is False


def test_log_source_run_skips_without_token():
    sent: list = []
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org",
        last_ok_at=None,
        environ={},
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert extra == []
    assert sent == []


def test_log_source_run_pb_down_does_not_mail():
    transport = FakeTransport([])
    sent: list = []

    def boom(method, url, headers, body=None):
        raise OSError("connection refused")

    transport.request = boom  # type: ignore[method-assign]
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org",
        last_ok_at="2026-08-28T12:00:00+02:00",
        environ={"PB_API_TOKEN": "tok", "SMTP_HOST": "mail.example", "SMTP_PORT": "587",
                 "SMTP_USER": "u", "SMTP_PASS": "p", "SMTP_FROM": "from@example.org"},
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent == []
    assert any(a["kind"] == "health_log_failed" and a["severity"] == "warn" for a in extra)


def test_log_source_run_first_fail_inserts_then_mails_then_patches():
    list_body = json.dumps({"items": []})
    create_body = json.dumps({"id": "rec1"})
    transport = FakeTransport(
        [
            HttpResponse(200, list_body),
            HttpResponse(200, create_body),
            HttpResponse(200, json.dumps({"id": "rec1"})),
        ]
    )
    sent: list = []
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url="https://example.org/programm",
        last_ok_at="2026-08-28T12:00:00+02:00",
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.infomaniak.com",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "noreply@example.org",
            "CHREISPLUS_SITE": "https://atlas.example",
        },
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert extra == []
    assert len(sent) == 1
    assert sent[0]["to"] == "info@chreisplus.ch"
    assert sent[0]["subject"] == "chreisplus: Quelle orte fehlgeschlagen"
    assert "https://atlas.example/de/" in sent[0]["body"]
    methods = [c[0] for c in transport.calls]
    assert methods == ["GET", "POST", "PATCH"]
    create_payload = json.loads(transport.calls[1][3].decode())
    assert create_payload["source_id"] == "orte"
    assert create_payload["instance"] == "beispiel-stadt"
    assert create_payload["health"] == "fail"
    assert create_payload["mail_sent"] is False
    assert "titel" not in json.dumps(create_payload)
    patch_payload = json.loads(transport.calls[2][3].decode())
    assert patch_payload == {"mail_sent": True, "mail_kind": "failure"}


def test_log_source_run_repeat_fail_does_not_mail():
    list_body = json.dumps({"items": [{"health": "fail", "mail_sent": True}]})
    create_body = json.dumps({"id": "rec2"})
    transport = FakeTransport(
        [HttpResponse(200, list_body), HttpResponse(200, create_body)]
    )
    sent: list = []
    log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={"PB_API_TOKEN": "tok"},
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent == []
    assert [c[0] for c in transport.calls] == ["GET", "POST"]


def test_log_source_run_smtp_failure_keeps_mail_sent_false():
    transport = FakeTransport(
        [
            HttpResponse(200, json.dumps({"items": []})),
            HttpResponse(200, json.dumps({"id": "rec1"})),
        ]
    )
    extra = log_source_run(
        _entry(),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.example",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "from@example.org",
        },
        transport=transport,
        smtp_send=lambda **kw: (_ for _ in ()).throw(OSError("smtp down")),
    )
    assert any(a["kind"] == "health_mail_failed" for a in extra)
    assert [c[0] for c in transport.calls] == ["GET", "POST"]


def test_log_source_run_recovery_mails_when_ok_after_fail():
    transport = FakeTransport(
        [
            HttpResponse(200, json.dumps({"items": [{"health": "fail", "mail_sent": True}]})),
            HttpResponse(200, json.dumps({"id": "rec3"})),
            HttpResponse(200, "{}"),
        ]
    )
    sent: list = []
    log_source_run(
        _entry(health="ok", item_count=8, alerts=[], errors=[]),
        instance="beispiel-stadt",
        gelaufen_am="2026-09-17T12:00:00+02:00",
        source_name="Test Orte",
        source_url=None,
        last_ok_at=None,
        environ={
            "PB_API_TOKEN": "tok",
            "SMTP_HOST": "mail.example",
            "SMTP_PORT": "587",
            "SMTP_USER": "u",
            "SMTP_PASS": "p",
            "SMTP_FROM": "from@example.org",
        },
        transport=transport,
        smtp_send=lambda **kw: sent.append(kw),
    )
    assert sent[0]["subject"] == "chreisplus: Quelle orte wieder in Ordnung"
