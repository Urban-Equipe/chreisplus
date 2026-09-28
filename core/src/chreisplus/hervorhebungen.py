from __future__ import annotations

import json
import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request
from urllib.request import urlopen as stdlib_urlopen

import yaml

from chreisplus.quellen_aktiv import escape_filter_value
from chreisplus.store.serialize import write_json

UrlOpen = Callable[..., object]

DEFAULT_PB_URL = "http://127.0.0.1:8090"
COLLECTION = "hervorhebungen"
SNAPSHOT_NAME = Path("state") / "hervorhebungen.json"
ENTITY_TYPES = frozenset({"treffpunkt", "aktivitaet", "ressource"})
STATUSES = frozenset({"tipp", "fixiert", "gesperrt"})
PAGE_SIZE = 200


@dataclass(frozen=True)
class SyncResult:
    ok: bool
    error: str | None = None


def snapshot_path(instance_dir: Path) -> Path:
    return instance_dir / SNAPSHOT_NAME


def format_instant(moment: datetime) -> str:
    utc = moment.astimezone(UTC)
    millis = utc.microsecond // 1000
    return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{millis:03d}Z"


def parse_instant(value: object) -> datetime | None:
    if not isinstance(value, str) or value.strip() == "":
        return None
    text = value.strip().replace(" ", "T")
    if text.endswith("Z"):
        text = f"{text[:-1]}+00:00"
    parsed = datetime.fromisoformat(text)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def read_tipp_laufzeit_tage(instance_dir: Path) -> int:
    path = instance_dir / "hervorhebung.yml"
    if not path.is_file():
        raise ValueError(f"Missing hervorhebung.yml at {path}")
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise TypeError(f"hervorhebung.yml must be a mapping: {path}")
    value = raw.get("tipp_laufzeit_tage")
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError(
            f"hervorhebung.yml tipp_laufzeit_tage must be a positive integer: {path}"
        )
    return value


def _pb_json(
    url: str,
    *,
    token: str,
    method: str = "GET",
    payload: dict | None = None,
    urlopen: UrlOpen,
) -> dict:
    data = None if payload is None else json.dumps(payload).encode()
    headers = {"Authorization": token, "Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    req = Request(url, data=data, method=method, headers=headers)
    try:
        with urlopen(req, timeout=30) as resp:
            raw = resp.read()
    except HTTPError as exc:
        detail = exc.read().decode(errors="replace")
        raise ValueError(f"HTTP {exc.code}: {detail}") from exc
    return json.loads(raw.decode()) if raw else {}


def _list_rows(
    *,
    base: str,
    token: str,
    instance_name: str,
    urlopen: UrlOpen,
) -> list[dict]:
    rows: list[dict] = []
    page = 1
    while page < 100:
        list_url = f"{base}/api/collections/{COLLECTION}/records?" + urlencode(
            {
                "page": page,
                "perPage": PAGE_SIZE,
                "filter": f'instance = "{escape_filter_value(instance_name)}"',
            }
        )
        listed = _pb_json(list_url, token=token, urlopen=urlopen)
        items = listed.get("items")
        if not isinstance(items, list):
            raise TypeError("hervorhebungen list has no items")
        rows.extend(items)
        total_pages = listed.get("totalPages", 1)
        if not isinstance(total_pages, int):
            raise ValueError("hervorhebungen list has no page count")
        # PocketBase 0.40 reports totalPages 0 when the filtered list is empty.
        if total_pages < 1:
            if items:
                raise ValueError("hervorhebungen list has no page count")
            return rows
        if page >= total_pages:
            return rows
        page += 1
    raise ValueError("hervorhebungen list did not end")


def _entry(row: dict, sichtbar: datetime | None, gueltig: datetime | None) -> dict:
    entity_id = row.get("entity_id")
    entity_typ = row.get("entity_typ")
    status = row.get("status")
    if not isinstance(entity_id, str) or entity_id == "":
        raise ValueError("hervorhebungen row is missing entity_id")
    if entity_typ not in ENTITY_TYPES:
        raise ValueError(f"hervorhebungen row has entity_typ {entity_typ}")
    if status not in STATUSES:
        raise ValueError(f"hervorhebungen row has status {status}")
    return {
        "entity_id": entity_id,
        "entity_typ": entity_typ,
        "status": status,
        "sichtbar_ab": None if sichtbar is None else format_instant(sichtbar),
        "gueltig_bis": None if gueltig is None else format_instant(gueltig),
    }


def _tip_opens_window(
    row: dict,
    sichtbar: datetime | None,
    gueltig: datetime | None,
    now: datetime,
) -> bool:
    if row.get("status") != "tipp":
        return False
    if sichtbar is None:
        return True
    if gueltig is None or gueltig >= now:
        return False
    letzter = parse_instant(row.get("letzter_tipp_am"))
    return letzter is not None and letzter > gueltig


def sync_hervorhebungen(
    instance_dir: Path,
    *,
    now: datetime,
    dry_run: bool = False,
    environ: Mapping[str, str] | None = None,
    urlopen: UrlOpen | None = None,
) -> SyncResult:
    env_map = os.environ if environ is None else environ
    token = env_map.get("PB_API_TOKEN", "").strip()
    if not token:
        return SyncResult(ok=True)
    opener = stdlib_urlopen if urlopen is None else urlopen
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    try:
        laufzeit = read_tipp_laufzeit_tage(instance_dir)
        base = (env_map.get("PB_URL", DEFAULT_PB_URL).strip() or DEFAULT_PB_URL).rstrip(
            "/"
        )
        rows = _list_rows(
            base=base,
            token=token,
            instance_name=instance_dir.name,
            urlopen=opener,
        )
        entries: list[dict] = []
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get("id"), str):
                raise TypeError("hervorhebungen row is missing an id")
            sichtbar = parse_instant(row.get("sichtbar_ab"))
            gueltig = parse_instant(row.get("gueltig_bis"))
            if _tip_opens_window(row, sichtbar, gueltig, now):
                sichtbar = now.astimezone(UTC)
                gueltig = sichtbar + timedelta(days=laufzeit)
                if not dry_run:
                    _pb_json(
                        f"{base}/api/collections/{COLLECTION}/records/{row['id']}",
                        token=token,
                        method="PATCH",
                        payload={
                            "sichtbar_ab": format_instant(sichtbar),
                            "gueltig_bis": format_instant(gueltig),
                        },
                        urlopen=opener,
                    )
            entries.append(_entry(row, sichtbar, gueltig))
        entries.sort(key=lambda item: (item["entity_typ"], item["entity_id"]))
        if not dry_run:
            write_json(
                snapshot_path(instance_dir),
                {"instance": instance_dir.name, "eintraege": entries},
            )
        return SyncResult(ok=True)
    except (
        URLError,
        HTTPError,
        TimeoutError,
        OSError,
        json.JSONDecodeError,
        KeyError,
        TypeError,
        ValueError,
    ) as exc:
        return SyncResult(ok=False, error=str(exc))
