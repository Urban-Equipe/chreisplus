from __future__ import annotations

from pathlib import Path

from chreisplus.register.models import Source


def read_payload(source: Source, fixtures_dir: Path) -> bytes:
    if source.url.startswith("file:"):
        rel = source.url.removeprefix("file:")
        return (fixtures_dir / rel).read_bytes()
    raise NotImplementedError("http(s) fetch is not used in Block 1 tests")
