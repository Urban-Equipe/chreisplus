from chreisplus.health import classify_source_health
from chreisplus.report import alert


def _decision(**kwargs):
    defaults = {
        "status": "ok",
        "alerts": [],
        "errors": [],
        "observed_count": 10,
        "previous_item_count": 10,
    }
    defaults.update(kwargs)
    return classify_source_health(**defaults)


def test_skipped_is_ok():
    d = _decision(status="skipped", observed_count=0, previous_item_count=None)
    assert d.health == "ok"
    assert d.suppress_deletes is False
    assert d.item_count == 0
    assert d.extra_alerts == ()


def test_source_failed_is_fail():
    d = _decision(
        status="failed",
        alerts=[alert("source_failed", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert d.health == "fail"
    assert d.suppress_deletes is False
    assert d.item_count == 0


def test_zero_records_after_files_is_fail():
    d = _decision(
        alerts=[alert("zero_records", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert d.health == "fail"
    assert d.extra_alerts == ()


def test_zero_records_first_run_is_warn():
    d = _decision(
        alerts=[alert("zero_records", "warn")],
        observed_count=0,
        previous_item_count=0,
    )
    assert d.health == "warn"


def test_drop_half_or_more_is_fail_and_suppresses_deletes():
    d = _decision(observed_count=3, previous_item_count=8)
    assert d.health == "fail"
    assert d.suppress_deletes is True
    assert d.item_count == 3
    assert d.previous_item_count == 8
    kinds = [a["kind"] for a in d.extra_alerts]
    assert kinds == ["item_count_drop"]
    assert d.extra_alerts[0]["severity"] == "alert"
    assert d.extra_alerts[0]["previous"] == 8
    assert d.extra_alerts[0]["current"] == 3


def test_drop_thirty_percent_is_warn_and_allows_deletes():
    d = _decision(observed_count=6, previous_item_count=10)
    assert d.health == "warn"
    assert d.suppress_deletes is False
    assert d.extra_alerts[0]["kind"] == "item_count_drop"
    assert d.extra_alerts[0]["severity"] == "warn"


def test_tiny_previous_count_skips_drop_detection():
    d = _decision(observed_count=1, previous_item_count=5)
    assert d.health == "ok"
    assert d.extra_alerts == ()


def test_zero_observed_does_not_add_drop_alert():
    d = _decision(
        alerts=[alert("zero_records", "alert")],
        observed_count=0,
        previous_item_count=8,
    )
    assert not any(a["kind"] == "item_count_drop" for a in d.extra_alerts)


def test_required_fields_half_is_fail():
    errors = [{"external_id": f"s:n{i}", "message": "titel"} for i in range(5)]
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "fail"
    assert d.suppress_deletes is False
    assert d.extra_alerts[0]["kind"] == "required_fields_missing"
    assert d.extra_alerts[0]["severity"] == "alert"
    assert d.extra_alerts[0]["rate"] == 0.5


def test_required_fields_twenty_percent_is_warn():
    errors = [{"external_id": f"s:n{i}", "message": "titel"} for i in range(2)]
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "warn"
    assert d.extra_alerts[0]["kind"] == "required_fields_missing"
    assert d.extra_alerts[0]["severity"] == "warn"


def test_missing_id_errors_do_not_count_toward_rate():
    errors = [{"external_id": None, "message": "missing external id"}] * 10
    d = _decision(observed_count=10, previous_item_count=10, errors=errors)
    assert d.health == "ok"
    assert d.extra_alerts == ()


def test_media_preserved_alert_severity_is_still_warn_health():
    d = _decision(alerts=[alert("media_preserved", "alert")])
    assert d.health == "warn"
    assert d.suppress_deletes is False


def test_geo_warn_is_warn():
    d = _decision(alerts=[alert("geo_missing", "warn", message="no coords")])
    assert d.health == "warn"


def test_healthy_run_is_ok():
    d = _decision()
    assert d.health == "ok"
    assert d.suppress_deletes is False
    assert d.extra_alerts == ()
    assert d.error_message is None


def test_fail_beats_warn():
    d = _decision(
        alerts=[alert("geo_missing", "warn")],
        observed_count=3,
        previous_item_count=8,
    )
    assert d.health == "fail"


def test_error_message_prefers_extra_alert_then_errors():
    d = _decision(observed_count=3, previous_item_count=8)
    assert "item_count_drop" in (d.error_message or "")
    d2 = _decision(
        errors=[{"external_id": "s:1", "message": "boom"}],
        observed_count=10,
        previous_item_count=10,
    )
    assert d2.error_message == "boom"
