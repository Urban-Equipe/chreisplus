import pytest

_ISOLATED_ENV = (
    "PB_API_TOKEN",
    "PB_URL",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
    "PIPELINE_ALERT_EMAIL",
    "CHREISPLUS_SITE",
    "PB_QUELLEN_LAEUFE_COLLECTION",
)


@pytest.fixture(autouse=True)
def isolate_health_log_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in _ISOLATED_ENV:
        monkeypatch.delenv(key, raising=False)
