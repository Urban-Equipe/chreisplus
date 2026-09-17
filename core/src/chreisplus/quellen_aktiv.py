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

from chreisplus.register.loader import load_quelle_file
from chreisplus.store.serialize import write_json

UrlOpen = Callable[..., object]

DEFAULT_PB_URL = "http://127.0.0.1:8090"
DEFAULT_COLLECTION = "quellen"
SNAPSHOT_NAME = Path("state") / "quellen_aktiv.json"


@dataclass(frozen=True)
class QuellenAktivEnv:
    pb_url: str
    pb_token: str
    pb_collection: str


@dataclass(frozen=True)
class SyncResult:
    ok: bool
    aktiv: dict[str, bool]
    error: str | None = None


def read_quellen_aktiv_env(environ: Mapping[str, str]) -> QuellenAktivEnv | None:
    token = environ.get("PB_API_TOKEN", "").strip()
    if not token:
        return None
    return QuellenAktivEnv(
        pb_url=environ.get("PB_URL", DEFAULT_PB_URL).strip() or DEFAULT_PB_URL,
        pb_token=token,
        pb_collection=(
            environ.get("PB_QUELLEN_COLLECTION", DEFAULT_COLLECTION).strip()
            or DEFAULT_COLLECTION
        ),
    )


def escape_filter_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def snapshot_path(instance_dir: Path) -> Path:
    return instance_dir / SNAPSHOT_NAME


def write_snapshot(
    instance_dir: Path, instance_name: str, aktiv: dict[str, bool]
) -> None:
    write_json(
        snapshot_path(instance_dir),
        {"instance": instance_name, "quellen": dict(aktiv)},
    )


def read_snapshot(instance_dir: Path) -> dict[str, bool] | None:
    path = snapshot_path(instance_dir)
    if not path.is_file():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    quellen = data["quellen"]
    return {str(k): bool(v) for k, v in quellen.items()}


def _load_sources(instance_dir: Path) -> list:
    sources = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        try:
            sources.append(load_quelle_file(path))
        except Exception:  # noqa: BLE001, S112
            continue
    return sources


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


def sync_quellen_aktiv(
    instance_dir: Path,
    *,
    dry_run: bool = False,
    environ: Mapping[str, str] | None = None,
    urlopen: UrlOpen | None = None,
) -> SyncResult:
    env_map = os.environ if environ is None else environ
    opener = stdlib_urlopen if urlopen is None else urlopen
    sources = _load_sources(instance_dir)
    instance_name = instance_dir.name
    yaml_aktiv = {source.id: bool(source.aktiv) for source in sources}
    pb = read_quellen_aktiv_env(env_map)
    if pb is None:
        if not dry_run:
            write_snapshot(instance_dir, instance_name, yaml_aktiv)
        return SyncResult(ok=True, aktiv=yaml_aktiv)

    try:
        aktiv: dict[str, bool] = {}
        base = pb.pb_url.rstrip("/")
        col = pb.pb_collection
        for source in sources:
            org_name = str(source.organisation["name"])
            filt = (
                f'instance = "{escape_filter_value(instance_name)}" && '
                f'source_id = "{escape_filter_value(source.id)}"'
            )
            list_url = f"{base}/api/collections/{col}/records?" + urlencode(
                {"page": 1, "perPage": 2, "filter": filt}
            )
            listed = _pb_json(list_url, token=pb.pb_token, urlopen=opener)
            items = listed.get("items") or []
            if len(items) > 1:
                return SyncResult(ok=False, aktiv={}, error="duplicate quellen row")
            if len(items) == 0:
                created = _pb_json(
                    f"{base}/api/collections/{col}/records",
                    token=pb.pb_token,
                    method="POST",
                    payload={
                        "source_id": source.id,
                        "instance": instance_name,
                        "name": source.name,
                        "organisation": org_name,
                        "aktiv": bool(source.aktiv),
                    },
                    urlopen=opener,
                )
                aktiv[source.id] = bool(created.get("aktiv", source.aktiv))
                continue
            row = items[0]
            patch: dict[str, str] = {}
            if row.get("name") != source.name:
                patch["name"] = source.name
            if row.get("organisation") != org_name:
                patch["organisation"] = org_name
            if patch:
                _pb_json(
                    f"{base}/api/collections/{col}/records/{row['id']}",
                    token=pb.pb_token,
                    method="PATCH",
                    payload=patch,
                    urlopen=opener,
                )
            aktiv[source.id] = bool(row["aktiv"])
        if not dry_run:
            write_snapshot(instance_dir, instance_name, aktiv)
        return SyncResult(ok=True, aktiv=aktiv)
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
        return SyncResult(ok=False, aktiv={}, error=str(exc))
