from __future__ import annotations

import re
from urllib.parse import urlsplit


_GZ_PATH_SEGMENT = re.compile(r"(?:^|/)(gz-[a-z0-9]+(?:-[a-z0-9]+)*)(?:/|$)")


def treffpunkt_id_from_url(url: str | None) -> str | None:
    """Return the canonical Treffpunkt id encoded in a GZ URL path."""
    if not url:
        return None
    match = _GZ_PATH_SEGMENT.search(urlsplit(url).path.lower())
    if match is None:
        return None
    return f"tp_{match.group(1)}"
