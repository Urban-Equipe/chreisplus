from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta
from pathlib import Path

from chreisplus.adapters.http import HttpConfig
from chreisplus.geo.geoadmin import GeoAdminGeocoder
from chreisplus.geo.geocode import (
    GEOCODER_ID,
    GEOCODER_VERSION,
    TTL_DAYS,
    Geocoder,
    GeoLookup,
    geocode_search_text,
    normalize_address_key,
    parse_address,
)
from chreisplus.store.serialize import write_json


def cache_key(address: str) -> str:
    """Key of a lookup: geocoder version plus the texts actually searched.

    Keying on the search texts, not the raw address, means a change in how
    an address is turned into a query never replays a stale miss for the
    old query; addresses that reduce to the same query share one entry.
    """
    searches = parse_address(address).searches()
    query = "|".join(normalize_address_key(text) for text, _number in searches)
    material = f"{GEOCODER_ID}:{GEOCODER_VERSION}:{query}"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


class CachedGeocoder:
    def __init__(self, inner: Geocoder, cache_dir: Path, now: datetime) -> None:
        self._inner = inner
        self._cache_dir = cache_dir
        self._now = now

    def geocode(self, address: str) -> GeoLookup:
        path = self._cache_dir / f"{cache_key(address)}.json"
        cached = _read(path, self._now)
        if cached is not None:
            return cached
        lookup = self._inner.geocode(address)
        if lookup.kind != "error":
            _write(path, address, lookup, self._now)
        return lookup


def build_production_geocoder(
    instance_dir: Path, http: HttpConfig, now: datetime
) -> CachedGeocoder:
    return CachedGeocoder(
        GeoAdminGeocoder(http=http),
        instance_dir / "state" / "cache" / "geocode",
        now,
    )


def _read(path: Path, now: datetime) -> GeoLookup | None:
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return None
    if not isinstance(raw, dict):
        return None
    if raw.get("version") != GEOCODER_VERSION:
        return None
    kind = raw.get("kind")
    if kind not in {"hit", "miss", "ambiguous", "implausible"}:
        return None
    stored_at = raw.get("stored_at")
    if not isinstance(stored_at, str):
        return None
    try:
        stored = datetime.fromisoformat(stored_at)
    except ValueError:
        return None
    if stored.tzinfo is None:
        return None
    ttl = raw.get("ttl_days")
    if kind == "hit":
        if ttl is not None:
            return None
    else:
        if ttl != TTL_DAYS.get(kind):
            return None
        if stored + timedelta(days=int(ttl)) < now:
            return None
    # Ambiguous lookups gained candidate points. A file from before that
    # field cannot be resolved and must be fetched again.
    if kind == "ambiguous" and "points" not in raw:
        return None
    lat = raw.get("lat")
    lon = raw.get("lon")
    origin = raw.get("origin")
    label = raw.get("label")
    message = raw.get("message")
    points: list[tuple[float, float]] = []
    raw_points = raw.get("points")
    if isinstance(raw_points, list):
        for row in raw_points:
            if (
                isinstance(row, list)
                and len(row) == 2
                and isinstance(row[0], (int, float))
                and not isinstance(row[0], bool)
                and isinstance(row[1], (int, float))
                and not isinstance(row[1], bool)
            ):
                points.append((float(row[0]), float(row[1])))
    return GeoLookup(
        kind=kind,
        lat=lat if isinstance(lat, (int, float)) else None,
        lon=lon if isinstance(lon, (int, float)) else None,
        origin=origin if isinstance(origin, str) else None,
        label=label if isinstance(label, str) else None,
        message=message if isinstance(message, str) else "",
        from_cache=True,
        points=tuple(points),
    )


def _write(path: Path, address: str, lookup: GeoLookup, now: datetime) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "address_normalized": normalize_address_key(address),
        "geocoder": GEOCODER_ID,
        "kind": lookup.kind,
        "label": lookup.label,
        "lat": lookup.lat,
        "lon": lookup.lon,
        "origin": lookup.origin,
        "search_text": geocode_search_text(address),
        "stored_at": now.isoformat(),
        "ttl_days": TTL_DAYS.get(lookup.kind),
        "version": GEOCODER_VERSION,
    }
    if lookup.message:
        payload["message"] = lookup.message
    if lookup.kind == "ambiguous" or lookup.points:
        payload["points"] = [[lat, lon] for lat, lon in lookup.points]
    write_json(path, payload)
