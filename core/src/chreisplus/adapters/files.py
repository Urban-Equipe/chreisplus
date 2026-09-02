from __future__ import annotations

from pathlib import Path

import chreisplus.adapters.http as http_mod
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

FETCH_TIMEOUT_S = 30


def read_payload(
    source: Source, fixtures_dir: Path, http: HttpConfig | None = None
) -> bytes:
    return get_payload(source.url, fixtures_dir, http)


def get_payload(url: str, fixtures_dir: Path, http: HttpConfig | None = None) -> bytes:
    if url.startswith("file:"):
        rel = url.removeprefix("file:")
        return (fixtures_dir / rel).read_bytes()
    if url.startswith(("http://", "https://")):
        return http_mod.get(url, http)
    raise ValueError(f"unsupported url scheme: {url!r}")
