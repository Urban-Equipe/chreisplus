import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from chreisplus.geo.geocode import GeoLookup
from chreisplus.geo.geocode_cache import CachedGeocoder
from chreisplus.store.serialize import dumps

NOW = datetime(2026, 9, 17, 19, 0, tzinfo=timezone(timedelta(hours=2)))


class CountingGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls = 0

    def geocode(self, address: str) -> GeoLookup:
        self.calls += 1
        return self.lookup


def test_hit_is_replayed_without_inner_call(tmp_path: Path):
    inner = CountingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address", label="A")
    )
    geocoder = CachedGeocoder(inner, tmp_path, NOW)
    first = geocoder.geocode("Teststrasse 1")
    second = geocoder.geocode("  TESTSTRASSE   1 ")
    assert inner.calls == 1
    assert first.from_cache is False
    assert second.from_cache is True
    assert second.lat == 47.38
    body = next(tmp_path.glob("*.json")).read_text(encoding="utf-8")
    assert body == dumps(
        {
            "address_normalized": "teststrasse 1",
            "geocoder": "geoadmin-searchserver",
            "kind": "hit",
            "label": "A",
            "lat": 47.38,
            "lon": 8.54,
            "origin": "address",
            "stored_at": NOW.isoformat(),
            "ttl_days": None,
            "version": 3,
        }
    )


def test_legacy_ambiguous_cache_without_points_is_refetched(tmp_path: Path):
    points = ((47.38, 8.54), (47.39, 8.55))
    inner = CountingGeocoder(
        GeoLookup(
            kind="ambiguous",
            message="multiple geocoder results",
            points=points,
        )
    )
    CachedGeocoder(inner, tmp_path, NOW).geocode("A")
    path = next(tmp_path.glob("*.json"))
    payload = json.loads(path.read_text(encoding="utf-8"))
    del payload["points"]
    path.write_text(dumps(payload), encoding="utf-8")
    again = CachedGeocoder(inner, tmp_path, NOW).geocode("A")
    assert inner.calls == 2
    assert again.from_cache is False
    assert again.points == points
    replay = CachedGeocoder(inner, tmp_path, NOW).geocode("A")
    assert inner.calls == 2
    assert replay.from_cache is True
    assert replay.points == points


def test_miss_expires_after_seven_days(tmp_path: Path):
    inner = CountingGeocoder(GeoLookup(kind="miss", message="no geocoder result"))
    geocoder = CachedGeocoder(inner, tmp_path, NOW)
    geocoder.geocode("Online")
    later = CachedGeocoder(inner, tmp_path, NOW + timedelta(days=7))
    later.geocode("Online")
    assert inner.calls == 1
    expired = CachedGeocoder(inner, tmp_path, NOW + timedelta(days=7, seconds=1))
    expired.geocode("Online")
    assert inner.calls == 2


def test_error_is_not_cached(tmp_path: Path):
    inner = CountingGeocoder(GeoLookup(kind="error", message="down"))
    geocoder = CachedGeocoder(inner, tmp_path, NOW)
    geocoder.geocode("A")
    geocoder.geocode("A")
    assert inner.calls == 2
    assert list(tmp_path.glob("*.json")) == []


def test_corrupt_cache_is_ignored(tmp_path: Path):
    inner = CountingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    geocoder = CachedGeocoder(inner, tmp_path, NOW)
    geocoder.geocode("A")
    path = next(tmp_path.glob("*.json"))
    path.write_text("{not json", encoding="utf-8")
    again = geocoder.geocode("A")
    assert inner.calls == 2
    assert again.from_cache is False


def test_gitignore_ignores_geocode_cache():
    root = Path(__file__).resolve().parents[3]
    text = (root / ".gitignore").read_text(encoding="utf-8")
    assert "**/state/cache/" in text


def test_naive_stored_at_is_cache_miss(tmp_path: Path):
    inner = CountingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    geocoder = CachedGeocoder(inner, tmp_path, NOW)
    geocoder.geocode("A")
    path = next(tmp_path.glob("*.json"))
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["stored_at"] = "2026-09-17T19:00:00"
    path.write_text(dumps(payload), encoding="utf-8")
    again = geocoder.geocode("A")
    assert inner.calls == 2
    assert again.from_cache is False


def test_cache_dir_created_on_write_not_init(tmp_path: Path):
    cache_dir = tmp_path / "geocode"
    inner = CountingGeocoder(GeoLookup(kind="error", message="down"))
    CachedGeocoder(inner, cache_dir, NOW)
    assert not cache_dir.exists()
    CachedGeocoder(inner, cache_dir, NOW).geocode("A")
    assert not cache_dir.exists()
    hit = CountingGeocoder(GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address"))
    CachedGeocoder(hit, cache_dir, NOW).geocode("A")
    assert cache_dir.is_dir()
