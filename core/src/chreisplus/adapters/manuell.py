from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    del fixtures_dir, http
    return copy.deepcopy(list(source.records))
