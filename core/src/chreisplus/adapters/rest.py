from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from chreisplus.adapters.files import read_payload
from chreisplus.register.models import Source


def fetch(source: Source, fixtures_dir: Path) -> list[dict[str, Any]]:
    raw = read_payload(source, fixtures_dir)
    data = json.loads(raw)
    if not isinstance(data, list):
        raise ValueError("REST payload must be a JSON array")
    return [item for item in data if isinstance(item, dict)]
