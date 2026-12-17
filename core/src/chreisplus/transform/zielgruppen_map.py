from __future__ import annotations

import re
from collections.abc import Iterable

# Order is the canonical output order: young to old.
ZIELGRUPPEN: tuple[str, ...] = (
    "kinder",
    "jugendliche",
    "familien",
    "erwachsene",
    "senioren",
)
_RANK = {value: index for index, value in enumerate(ZIELGRUPPEN)}


def validate_zielgruppen_config(
    mapping: dict[str, list[str] | str] | None,
    defaults: list[str] | None,
) -> None:
    """Reject a source whose mapping or defaults name an unknown audience."""
    for pattern, targets in (mapping or {}).items():
        try:
            re.compile(pattern)
        except re.error as exc:
            raise ValueError(
                f"zielgruppen_mapping: invalid pattern {pattern!r}: {exc}"
            ) from exc
        for target in _as_list(targets):
            if target not in _RANK:
                raise ValueError(
                    f"zielgruppen_mapping: unknown zielgruppe {target!r} "
                    f"for {pattern!r}"
                )
    for target in defaults or []:
        if target not in _RANK:
            raise ValueError(f"defaults.zielgruppen: unknown zielgruppe {target!r}")


def apply_zielgruppen_mapping(
    raw_values: str | list[str] | None,
    mapping: dict[str, list[str] | str] | None,
    defaults: list[str] | None,
) -> list[str]:
    """Map scraped audience text to the sorted, deduplicated vocabulary.

    Each comma-separated value (of a string, or of a list of strings and
    lists, as a ``list`` mapping of several fields yields) is matched case-insensitively against the
    ``mapping`` regexes (``re.search``). A value that already is a vocabulary
    word counts as itself. Everything else is dropped. When nothing remains the
    ``defaults`` apply; an empty result means "not specified".
    """
    items = [
        item.strip()
        for value in _flat(raw_values)
        for item in value.split(",")
        if item.strip()
    ]
    found: set[str] = set()
    for item in items:
        if item.lower() in _RANK:
            found.add(item.lower())
        for pattern, targets in (mapping or {}).items():
            if re.search(pattern, item, flags=re.IGNORECASE):
                found.update(t for t in _as_list(targets) if t in _RANK)
    if not found:
        found = {value for value in defaults or [] if value in _RANK}
    return sorted(found, key=_RANK.__getitem__)


def _flat(value: object) -> list[str]:
    """The strings in a value, a list of them or a list of such lists."""
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [text for item in value for text in _flat(item)]
    return []


def _as_list(targets: Iterable[str] | str) -> list[str]:
    return [targets] if isinstance(targets, str) else list(targets)
