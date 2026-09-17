from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from chreisplus.store.serialize import write_json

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
