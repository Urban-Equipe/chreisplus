from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

from chreisplus.adapters import crawl, ics, jsonld, manuell, rest, rss
from chreisplus.adapters.http import HttpConfig
from chreisplus.register.models import Source

ADAPTERS: dict[str, Callable[..., list[dict[str, Any]]]] = {
    "crawl": crawl.fetch,
    "manuell": manuell.fetch,
    "ics": ics.fetch,
    "rss": rss.fetch,
    "jsonld": jsonld.fetch,
    "rest": rest.fetch,
}


def fetch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
) -> list[dict[str, Any]]:
    try:
        fn = ADAPTERS[source.adapter]
    except KeyError as exc:
        raise ValueError(f"unknown adapter {source.adapter}") from exc
    return fn(source, fixtures_dir, http)
