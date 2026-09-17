from __future__ import annotations

from dataclasses import dataclass

from chreisplus.report import alert

DROP_FAIL_RATIO = 0.5
DROP_WARN_RATIO = 0.7
MIN_PREVIOUS_FOR_DROP = 6
ERROR_FAIL_RATE = 0.5
ERROR_WARN_RATE = 0.2
MIN_OBSERVED_FOR_ERROR_RATE = 5

_RANK = {"ok": 0, "warn": 1, "fail": 2}


@dataclass(frozen=True)
class HealthDecision:
    health: str
    suppress_deletes: bool
    extra_alerts: tuple[dict, ...]
    item_count: int
    previous_item_count: int | None
    error_message: str | None


def classify_source_health(
    *,
    status: str,
    alerts: list[dict],
    errors: list[dict],
    observed_count: int,
    previous_item_count: int | None,
) -> HealthDecision:
    extra: list[dict] = []
    health = "ok"
    suppress_deletes = False

    def bump(next_health: str) -> None:
        nonlocal health
        if _RANK[next_health] > _RANK[health]:
            health = next_health

    if status == "skipped":
        return HealthDecision(
            health="ok",
            suppress_deletes=False,
            extra_alerts=(),
            item_count=observed_count,
            previous_item_count=previous_item_count,
            error_message=None,
        )

    kinds = {item.get("kind") for item in alerts}
    if status == "failed" or "source_failed" in kinds:
        bump("fail")
    if any(item.get("kind") == "zero_records" for item in alerts):
        zero = next(item for item in alerts if item.get("kind") == "zero_records")
        bump("fail" if zero.get("severity") == "alert" else "warn")

    if (
        status != "failed"
        and observed_count > 0
        and previous_item_count is not None
        and previous_item_count >= MIN_PREVIOUS_FOR_DROP
    ):
        ratio = observed_count / previous_item_count
        if ratio <= DROP_FAIL_RATIO:
            extra.append(
                alert(
                    "item_count_drop",
                    "alert",
                    previous=previous_item_count,
                    current=observed_count,
                    message=(
                        "item_count_drop: "
                        f"{observed_count} of {previous_item_count} previous items"
                    ),
                )
            )
            bump("fail")
            suppress_deletes = True
        elif ratio <= DROP_WARN_RATIO:
            extra.append(
                alert(
                    "item_count_drop",
                    "warn",
                    previous=previous_item_count,
                    current=observed_count,
                    message=(
                        "item_count_drop: "
                        f"{observed_count} of {previous_item_count} previous items"
                    ),
                )
            )
            bump("warn")

    observed_errors = sum(1 for item in errors if item.get("external_id"))
    if (
        status != "failed"
        and observed_count >= MIN_OBSERVED_FOR_ERROR_RATE
    ):
        rate = observed_errors / observed_count
        if rate >= ERROR_FAIL_RATE:
            extra.append(
                alert(
                    "required_fields_missing",
                    "alert",
                    rate=rate,
                    message=f"required_fields_missing: {rate:.0%} of observed records",
                )
            )
            bump("fail")
        elif rate >= ERROR_WARN_RATE:
            extra.append(
                alert(
                    "required_fields_missing",
                    "warn",
                    rate=rate,
                    message=f"required_fields_missing: {rate:.0%} of observed records",
                )
            )
            bump("warn")

    if health != "fail":
        for item in alerts:
            if item.get("kind") == "media_preserved":
                bump("warn")
            elif item.get("severity") == "warn":
                bump("warn")

    message = None
    if extra:
        message = str(extra[0].get("message") or extra[0]["kind"])
    elif errors:
        message = str(errors[0].get("message") or "")
    elif alerts:
        first = alerts[0]
        message = str(first.get("message") or first.get("kind") or "")
    if message == "":
        message = None

    return HealthDecision(
        health=health,
        suppress_deletes=suppress_deletes,
        extra_alerts=tuple(extra),
        item_count=observed_count,
        previous_item_count=previous_item_count,
        error_message=message,
    )
