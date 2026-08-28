from __future__ import annotations

from datetime import datetime, timedelta

_THRESHOLDS = {
    "taeglich": timedelta(hours=20),
    "woechentlich": timedelta(days=6),
    "monatlich": timedelta(days=25),
}


def is_due(frequenz: str, last_success: datetime | None, now: datetime) -> bool:
    if frequenz == "manuell":
        return False
    if last_success is None:
        return True
    return (now - last_success) >= _THRESHOLDS[frequenz]
