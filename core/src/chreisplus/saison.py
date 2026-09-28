from __future__ import annotations

import json
import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request
from urllib.request import urlopen as stdlib_urlopen

import yaml

from chreisplus.store.serialize import write_json

UrlOpen = Callable[..., object]

DEFAULT_PB_URL = "http://127.0.0.1:8090"
DEFAULT_COLLECTION = "saison"
SEASON_KEYS = ("fruehling", "sommer", "herbst", "winter")


@dataclass(frozen=True)
class SaisonEnv:
    pb_url: str
    pb_token: str
    pb_collection: str


@dataclass(frozen=True)
class SaisonSyncResult:
    ok: bool
    saison: str | None = None
    error: str | None = None


def read_saison_env(environ: Mapping[str, str]) -> SaisonEnv | None:
    token = environ.get("PB_API_TOKEN", "").strip()
    if not token:
        return None
    return SaisonEnv(
        pb_url=environ.get("PB_URL", DEFAULT_PB_URL).strip() or DEFAULT_PB_URL,
        pb_token=token,
        pb_collection=(
            environ.get("PB_SAISON_COLLECTION", DEFAULT_COLLECTION).strip()
            or DEFAULT_COLLECTION
        ),
    )


def escape_filter_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def snapshot_path(instance_dir: Path) -> Path:
    return instance_dir / "state" / "saison.json"


def read_theme_active_season(instance_dir: Path) -> str | None:
    path = instance_dir / "theme.yml"
    if not path.is_file():
        return None
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError:
        return None
    if not isinstance(raw, dict):
        return None
    season = raw.get("active_season")
    if season not in SEASON_KEYS:
        return None
    return str(season)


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


def sync_saison(
    instance_dir: Path,
    *,
    dry_run: bool = False,
    environ: Mapping[str, str] | None = None,
    urlopen: UrlOpen | None = None,
) -> SaisonSyncResult:
    env_map = os.environ if environ is None else environ
    opener = stdlib_urlopen if urlopen is None else urlopen
    pb = read_saison_env(env_map)
    path = snapshot_path(instance_dir)
    if pb is None:
        if not dry_run and path.is_file():
            path.unlink()
        return SaisonSyncResult(ok=True, saison=None)

    try:
        instance_name = instance_dir.name
        base = pb.pb_url.rstrip("/")
        col = pb.pb_collection
        filt = f'instance = "{escape_filter_value(instance_name)}"'
        list_url = f"{base}/api/collections/{col}/records?" + urlencode(
            {"page": 1, "perPage": 2, "filter": filt}
        )
        listed = _pb_json(list_url, token=pb.pb_token, urlopen=opener)
        items = listed.get("items") or []
        if len(items) > 1:
            return SaisonSyncResult(ok=False, error="duplicate saison row")
        if len(items) == 0:
            seeded = read_theme_active_season(instance_dir)
            if seeded is None:
                return SaisonSyncResult(
                    ok=False, error="theme.yml active_season missing"
                )
            created = _pb_json(
                f"{base}/api/collections/{col}/records",
                token=pb.pb_token,
                method="POST",
                payload={"instance": instance_name, "saison": seeded},
                urlopen=opener,
            )
            saison = created.get("saison", seeded)
        else:
            saison = items[0].get("saison")
        if saison not in SEASON_KEYS:
            return SaisonSyncResult(ok=False, error="invalid saison")
        if not dry_run:
            write_json(path, {"instance": instance_name, "saison": saison})
        return SaisonSyncResult(ok=True, saison=str(saison))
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
        return SaisonSyncResult(ok=False, error=str(exc))
