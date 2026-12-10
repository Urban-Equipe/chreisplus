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
    "graphql": graphql.fetch,
    "manuell": manuell.fetch,
    "ics": ics.fetch,
    "rss": rss.fetch,
    "jsonld": jsonld.fetch,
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
        records = rest.fetch(source, fixtures_dir, http, now=now)
        if source.skip_records is not None:
            records = crawl.skip_records(records, source.skip_records)
        if source.follow is None:
            return AdapterBatch(records=records)
        # a JSON listing may point at HTML detail pages, read like a crawl follow
        issues, skipped, followed_ok = crawl.apply_follow(
            records,
            source.follow,
            fixtures_dir,
            http,
            source_id=source.id,
            external_id_path=source.external_id_path,
            follow_prior=follow_prior or {},
            base_url=source.public_url or source.url,
        )
        return AdapterBatch(
            records=records,
            issues=issues,
            skipped_follow=skipped,
            followed_ok=followed_ok,
        )
    try:
        fn = ADAPTERS[source.adapter]
    except KeyError as exc:
        raise ValueError(f"unknown adapter {source.adapter}") from exc
    return AdapterBatch(records=fn(source, fixtures_dir, http))
