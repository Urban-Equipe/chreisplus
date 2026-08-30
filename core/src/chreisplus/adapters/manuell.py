from __future__ import annotations

from pathlib import Path

from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict]:
    raise NotImplementedError(f"adapter {source.adapter!r} is not implemented")
