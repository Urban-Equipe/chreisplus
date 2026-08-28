from __future__ import annotations

from pathlib import Path

from chreisplus.register.models import Source


def fetch(source: Source, fixtures_dir: Path) -> list[dict]:
    raise NotImplementedError(f"adapter {source.adapter!r} is not implemented")
