from __future__ import annotations

from pathlib import Path
from urllib.request import Request, urlopen

from chreisplus.register.models import Source

FETCH_TIMEOUT_S = 30
_USER_AGENT = "chreisplus/0.1"


def read_payload(source: Source, fixtures_dir: Path) -> bytes:
    if source.url.startswith("file:"):
        rel = source.url.removeprefix("file:")
        return (fixtures_dir / rel).read_bytes()
    if source.url.startswith(("http://", "https://")):
        return _fetch_http(source.url)
    raise ValueError(f"unsupported url scheme: {source.url!r}")


def _fetch_http(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": _USER_AGENT})
    with urlopen(request, timeout=FETCH_TIMEOUT_S) as response:
        return response.read()
