from __future__ import annotations

import json
import os
import smtplib
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from chreisplus.report import alert

DEFAULT_ALERT_EMAIL = "info@chreisplus.ch"
_ERROR_MESSAGE_MAX = 2000
_SOURCE_URL_MAX = 2000
_HTTP_TIMEOUT_S = 10


@dataclass(frozen=True)
class PreviousLauf:
    health: str
    mail_sent: bool


def decide_mail(
    health: str, previous: PreviousLauf | None, *, status: str = "ok"
) -> str | None:
    if status == "skipped":
        return None
    prev_health = previous.health if previous is not None else None
    prev_sent = previous.mail_sent if previous is not None else False
    if health == "fail":
        if prev_health != "fail":
            return "failure"
        if not prev_sent:
            return "failure"
        return None
    if health == "ok" and prev_health == "fail":
        return "recovery"
    return None


def failure_mail(
    *,
    source_id: str,
    source_name: str,
    status: str,
    health: str,
    error_message: str | None,
    item_count: int,
    previous_item_count: int | None,
    source_url: str | None,
    last_ok_at: str | None,
    diagnosis_url: str | None,
    quellen_url: str | None,
) -> tuple[str, str]:
    lines = [
        f"name: {source_name}",
        f"source_id: {source_id}",
        f"status: {status}",
        f"health: {health}",
        f"error_message: {error_message or '-'}",
        f"item_count: {item_count}",
        f"previous_item_count: {previous_item_count if previous_item_count is not None else '-'}",
        f"source_url: {source_url or '-'}",
        f"last_ok_at: {last_ok_at or '-'}",
    ]
    if diagnosis_url:
        lines.append(f"diagnosis: {diagnosis_url}")
    if quellen_url:
        lines.append(f"quellenverzeichnis: {quellen_url}")
    return f"chreisplus: Quelle {source_id} fehlgeschlagen", "\n".join(lines) + "\n"


def recovery_mail(
    *,
    source_id: str,
    item_count: int,
    gelaufen_am: str,
) -> tuple[str, str]:
    body = (
        f"source_id: {source_id}\n"
        f"item_count: {item_count}\n"
        f"gelaufen_am: {gelaufen_am}\n"
    )
    return f"chreisplus: Quelle {source_id} wieder in Ordnung", body


@dataclass(frozen=True)
class HttpResponse:
    status: int
    body: str


class HttpTransport(Protocol):
    def request(
        self,
        method: str,
        url: str,
        headers: dict[str, str],
        body: bytes | None = None,
    ) -> HttpResponse: ...


class UrllibTransport:
    def request(
        self,
        method: str,
        url: str,
        headers: dict[str, str],
        body: bytes | None = None,
    ) -> HttpResponse:
        request = urllib.request.Request(
            url, data=body, headers=dict(headers), method=method
        )
        try:
            with urllib.request.urlopen(request, timeout=_HTTP_TIMEOUT_S) as response:
                return HttpResponse(
                    status=response.status, body=response.read().decode()
                )
        except urllib.error.HTTPError as exc:
            body_text = exc.read().decode() if exc.fp is not None else ""
            return HttpResponse(status=exc.code, body=body_text)


@dataclass(frozen=True)
class HealthLogEnv:
    pb_url: str
    pb_token: str
    pb_collection: str
    smtp_host: str | None
    smtp_port: int | None
    smtp_user: str | None
    smtp_pass: str | None
    smtp_from: str | None
    alert_email: str
    public_site: str | None

    @property
    def smtp_ready(self) -> bool:
        return bool(
            self.smtp_host
            and self.smtp_port
            and self.smtp_user
            and self.smtp_pass
            and self.smtp_from
        )


def read_health_log_env(environ: Mapping[str, str]) -> HealthLogEnv | None:
    token = (environ.get("PB_API_TOKEN") or "").strip()
    if not token:
        return None
    port_raw = (environ.get("SMTP_PORT") or "").strip()
    try:
        smtp_port = int(port_raw) if port_raw else None
    except ValueError:
        smtp_port = None
    return HealthLogEnv(
        pb_url=(environ.get("PB_URL") or "").strip() or "http://127.0.0.1:8090",
        pb_token=token,
        pb_collection=(
            (environ.get("PB_QUELLEN_LAEUFE_COLLECTION") or "").strip()
            or "quellen_laeufe"
        ),
        smtp_host=_optional_env(environ, "SMTP_HOST"),
        smtp_port=smtp_port,
        smtp_user=_optional_env(environ, "SMTP_USER"),
        smtp_pass=_optional_env(environ, "SMTP_PASS"),
        smtp_from=_optional_env(environ, "SMTP_FROM"),
        alert_email=(environ.get("PIPELINE_ALERT_EMAIL") or "").strip()
        or DEFAULT_ALERT_EMAIL,
        public_site=_optional_env(environ, "CHREISPLUS_SITE"),
    )


def _optional_env(environ: Mapping[str, str], key: str) -> str | None:
    value = (environ.get(key) or "").strip()
    return value or None


def _escape_filter_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


class QuellenLaeufeClient:
    def __init__(self, env: HealthLogEnv, transport: HttpTransport) -> None:
        self._env = env
        self._transport = transport
        self._records_url = (
            f"{env.pb_url.rstrip('/')}/api/collections/{env.pb_collection}/records"
        )

    def latest(self, instance: str, source_id: str) -> PreviousLauf | None:
        query = urllib.parse.urlencode(
            {
                "filter": (
                    f'instance = "{_escape_filter_value(instance)}" && '
                    f'source_id = "{_escape_filter_value(source_id)}" && '
                    'status != "skipped"'
                ),
                "sort": "-gelaufen_am",
                "perPage": "1",
            }
        )
        payload = self._json("GET", f"{self._records_url}?{query}")
        items = payload.get("items") or []
        if not items:
            return None
        item = items[0]
        return PreviousLauf(
            health=item["health"],
            mail_sent=bool(item.get("mail_sent")),
        )

    def create(self, payload: dict) -> str:
        created = self._json("POST", self._records_url, payload)
        return created["id"]

    def mark_mail_sent(self, record_id: str, mail_kind: str) -> None:
        self._json(
            "PATCH",
            f"{self._records_url}/{record_id}",
            {"mail_sent": True, "mail_kind": mail_kind},
        )

    def _json(
        self,
        method: str,
        url: str,
        payload: dict | None = None,
    ) -> dict:
        headers = {"Authorization": self._env.pb_token}
        body = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            body = json.dumps(payload).encode()
        response = self._transport.request(method, url, headers, body)
        if not (200 <= response.status < 300):
            snippet = (response.body or "").strip()[:200]
            suffix = f": {snippet}" if snippet else ""
            raise RuntimeError(f"PocketBase HTTP {response.status}{suffix}")
        if not response.body:
            return {}
        data = json.loads(response.body)
        return data if isinstance(data, dict) else {}


def send_smtp(
    env: HealthLogEnv,
    *,
    to: str,
    subject: str,
    body: str,
    smtp_send: Callable | None = None,
) -> None:
    if smtp_send is not None:
        smtp_send(to=to, subject=subject, body=body)
        return
    if not env.smtp_ready:
        raise RuntimeError("SMTP not configured")
    message = EmailMessage()
    message["From"] = env.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    if env.smtp_port == 465:
        with smtplib.SMTP_SSL(
            env.smtp_host, env.smtp_port, timeout=_HTTP_TIMEOUT_S
        ) as smtp:
            smtp.login(env.smtp_user, env.smtp_pass)
            smtp.send_message(message)
        return
    with smtplib.SMTP(env.smtp_host, env.smtp_port, timeout=_HTTP_TIMEOUT_S) as smtp:
        smtp.ehlo()
        smtp.starttls()
        smtp.ehlo()
        smtp.login(env.smtp_user, env.smtp_pass)
        smtp.send_message(message)


def log_source_run(
    entry: dict,
    *,
    instance: str,
    gelaufen_am: str,
    source_name: str,
    source_url: str | None,
    last_ok_at: str | None,
    environ: Mapping[str, str] | None = None,
    transport: HttpTransport | None = None,
    smtp_send: Callable | None = None,
) -> list[dict]:
    try:
        env = read_health_log_env(os.environ if environ is None else environ)
        if env is None:
            return []
        client = QuellenLaeufeClient(env, transport or UrllibTransport())
        previous = client.latest(instance, entry["id"])
        kind = decide_mail(entry["health"], previous, status=entry.get("status") or "")
        record_id = client.create(
            _create_payload(entry, instance, gelaufen_am, source_url)
        )
        if kind is None:
            return []
        subject, body = _compose_mail(
            kind,
            entry,
            source_name=source_name,
            source_url=source_url,
            last_ok_at=last_ok_at,
            gelaufen_am=gelaufen_am,
            env=env,
        )
        try:
            send_smtp(
                env,
                to=env.alert_email,
                subject=subject,
                body=body,
                smtp_send=smtp_send,
            )
        except Exception as exc:  # noqa: BLE001
            return [alert("health_mail_failed", "warn", message=str(exc))]
        client.mark_mail_sent(record_id, kind)
        return []
    except Exception as exc:  # noqa: BLE001
        return [alert("health_log_failed", "warn", message=str(exc))]


def _create_payload(
    entry: dict,
    instance: str,
    gelaufen_am: str,
    source_url: str | None,
) -> dict:
    truncated_url = source_url[:_SOURCE_URL_MAX] if source_url else source_url
    return {
        "source_id": entry["id"],
        "instance": instance,
        "gelaufen_am": gelaufen_am,
        "status": entry["status"],
        "health": entry["health"],
        "item_count": entry.get("item_count", 0),
        "previous_item_count": entry.get("previous_item_count"),
        "error_message": _error_message(entry),
        "alerts": list(entry.get("alerts") or []),
        "source_url": truncated_url,
        "mail_sent": False,
    }


def _error_message(entry: dict) -> str | None:
    raw = entry.get("error_message")
    if raw:
        return str(raw)[:_ERROR_MESSAGE_MAX]
    for item in entry.get("alerts") or []:
        if (
            isinstance(item, dict)
            and item.get("severity") == "alert"
            and item.get("message")
        ):
            return str(item["message"])[:_ERROR_MESSAGE_MAX]
    for err in entry.get("errors") or []:
        if isinstance(err, dict) and err.get("message"):
            return str(err["message"])[:_ERROR_MESSAGE_MAX]
    for item in entry.get("alerts") or []:
        if isinstance(item, dict) and item.get("message"):
            return str(item["message"])[:_ERROR_MESSAGE_MAX]
    return None


def _compose_mail(
    kind: str,
    entry: dict,
    *,
    source_name: str,
    source_url: str | None,
    last_ok_at: str | None,
    gelaufen_am: str,
    env: HealthLogEnv,
) -> tuple[str, str]:
    if kind == "recovery":
        return recovery_mail(
            source_id=entry["id"],
            item_count=int(entry.get("item_count") or 0),
            gelaufen_am=gelaufen_am,
        )
    site = env.public_site.rstrip("/") if env.public_site else None
    return failure_mail(
        source_id=entry["id"],
        source_name=source_name,
        status=entry["status"],
        health=entry["health"],
        error_message=_error_message(entry),
        item_count=int(entry.get("item_count") or 0),
        previous_item_count=entry.get("previous_item_count"),
        source_url=source_url,
        last_ok_at=last_ok_at,
        diagnosis_url=f"{site}/de/" if site else None,
        quellen_url=f"{site}/de/quellen/" if site else None,
    )
