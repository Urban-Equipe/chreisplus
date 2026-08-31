from __future__ import annotations

import re
from urllib.parse import urlsplit


_GZ_PATH_SEGMENT = re.compile(r"(?:^|/)(gz-[a-z0-9]+(?:-[a-z0-9]+)*)(?:/|$)")


def gz_slug_from_url(url: str | None) -> str | None:
    """Return the GZ slug encoded in a URL path."""
    if not url:
        return None
    match = _GZ_PATH_SEGMENT.search(urlsplit(url).path.lower())
    if match is None:
        return None
    return match.group(1)


def treffpunkt_id_from_url(url: str | None) -> str | None:
    """Return the canonical Treffpunkt id encoded in a GZ URL path."""
    slug = gz_slug_from_url(url)
    return f"tp_{slug}" if slug else None
