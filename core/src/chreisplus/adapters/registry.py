from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any

from chreisplus.adapters import crawl, geojson, graphql, ics, jsonld, manuell, rest, rss
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.result import AdapterBatch
from chreisplus.register.models import Source

ADAPTERS: dict[str, Callable[..., list[dict[str, Any]]]] = {
    "crawl": crawl.fetch,
    "geojson": geojson.fetch,
    "graphql": graphql.fetch,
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
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    return fetch_batch(source, fixtures_dir, http, now=now).records


def fetch_batch(
    source: Source,
    fixtures_dir: Path,
    http: HttpConfig | None = None,
    follow_prior: dict | None = None,
    now: datetime | None = None,
) -> AdapterBatch:
    if source.adapter == "crawl":
        return crawl.fetch_batch(source, fixtures_dir, http, follow_prior=follow_prior)
    if source.adapter == "geojson":
        return geojson.fetch_batch(source, fixtures_dir, http)
    if source.adapter == "rest":
        return AdapterBatch(records=rest.fetch(source, fixtures_dir, http, now=now))
    try:
        fn = ADAPTERS[source.adapter]
    except KeyError as exc:
        raise ValueError(f"unknown adapter {source.adapter}") from exc
    return AdapterBatch(records=fn(source, fixtures_dir, http))
