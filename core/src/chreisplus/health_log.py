from __future__ import annotations

from dataclasses import dataclass

DEFAULT_ALERT_EMAIL = "info@chreisplus.ch"


@dataclass(frozen=True)
class PreviousLauf:
    health: str
    mail_sent: bool


def decide_mail(health: str, previous: PreviousLauf | None) -> str | None:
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
