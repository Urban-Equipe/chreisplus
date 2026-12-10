from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from chreisplus.register.models import SkipRecords


def _normalised(value: str) -> str:
    """Case and punctuation do not tell two titles apart."""
    return " ".join(re.sub(r"[^\w]+", " ", value.casefold()).split())


def drop_rows(
    rows: list[dict[str, Any]],
    skips: tuple[SkipRecords, ...],
    read: Callable[[dict[str, Any], str], Any],
) -> list[dict[str, Any]]:
    """Leave out the rows that match any skip rule.

    A ``pattern`` rule drops a row whose field matches it. A ``notice`` rule
    drops a row whose field starts like a notice ("Keine X", "Abgesagt: X")
    only when the rest, X, is the field value of another row of the run.
    """
    text = [(skip, lambda row, s=skip: str(read(row, s.field) or "")) for skip in skips]
    known: dict[str, set[str]] = {}
    for skip, get in text:
        if skip.notice:
            known[skip.field] = {_normalised(get(row)) for row in rows}
    compiled = [
        (skip, get, re.compile(skip.notice or skip.pattern)) for skip, get in text
    ]

    def dropped(row: dict[str, Any]) -> bool:
        for skip, get, regex in compiled:
            value = get(row)
            match = regex.search(value)
            if match is None:
                continue
            if not skip.notice:
                return True
            rest = _normalised(value[match.end() :])
            if rest and rest != _normalised(value) and rest in known[skip.field]:
                return True
        return False

    return [row for row in rows if not dropped(row)]
