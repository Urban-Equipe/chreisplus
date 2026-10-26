from __future__ import annotations

from pathlib import Path
from typing import Any

import feedparser

from chreisplus.adapters.files import read_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    raw = read_payload(source, fixtures_dir, http)
    parsed = feedparser.parse(raw)
    rows: list[dict[str, Any]] = []
    for entry in parsed.entries:
        rows.append(
            {
                "id": entry.get("id") or entry.get("guid") or "",
                "title": entry.get("title") or "",
                "link": entry.get("link") or "",
                "summary": entry.get("summary") or "",
                "published": entry.get("published") or "",
                "image": _enclosure_image(entry),
            }
        )
    return rows


def _enclosure_image(entry: Any) -> str | None:
    for link in entry.get("links") or []:
        if link.get("rel") != "enclosure":
            continue
        href = str(link.get("href") or "").strip()
        if href and str(link.get("type") or "").startswith("image/"):
            return href
    return None
