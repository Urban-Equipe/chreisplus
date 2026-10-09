from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from chreisplus.store.paths import entity_path, source_dir
from chreisplus.store.serialize import dumps, write_json

LAST_SEEN_PATH = Path("state") / "last_seen.json"


def load_index(instance_dir: Path, entitaet: str, source_id: str) -> dict[str, Path]:
    index: dict[str, Path] = {}
    base = source_dir(instance_dir, entitaet, source_id)
    if not base.is_dir():
        return index

    if entitaet == "organisation":
        register_path = base / f"{source_id}.json"
        if register_path.is_file():
            data = json.loads(register_path.read_text(encoding="utf-8"))
            key = data.get("external_id")
            if isinstance(key, str):
                index[key] = register_path
        extra_dir = base / source_id
        if extra_dir.is_dir():
            for path in sorted(extra_dir.glob("*.json")):
                data = json.loads(path.read_text(encoding="utf-8"))
                key = data.get("external_id")
                if isinstance(key, str):
                    index[key] = path
        return index

    for path in sorted(base.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        key = data.get("external_id")
        if isinstance(key, str):
            index[key] = path
    return index


def upsert(
    instance_dir: Path,
    doc: dict,
    entitaet: str,
    source_id: str,
    index: dict[str, Path] | None = None,
) -> str:
    external_id = doc["external_id"]
    if index is None:
        index = load_index(instance_dir, entitaet, source_id)
    existing_path = index.get(external_id)

    to_write = {k: v for k, v in doc.items() if k != "last_seen"}

    if existing_path is None:
        path = entity_path(
            instance_dir,
            entitaet,
            source_id,
            to_write["id"],
            external_id=external_id,
        )
        write_json(path, to_write)
        index[external_id] = path
        return "new"

    existing = json.loads(existing_path.read_text(encoding="utf-8"))
    if existing.get("manuell_bearbeitet"):
        return "skipped_manual"

    to_write["first_seen"] = existing["first_seen"]
    to_write["id"] = existing["id"]
    to_write["slug"] = existing["slug"]
    text = dumps(to_write)
    if existing_path.read_text(encoding="utf-8") == text:
        return "unchanged"
    existing_path.write_text(text, encoding="utf-8")
    return "changed"


def delete_missing(
    instance_dir: Path,
    entitaet: str,
    source_id: str,
    observed_keys: set[str],
    index: dict[str, Path] | None = None,
) -> list[str]:
    deleted: list[str] = []
    if index is None:
        index = load_index(instance_dir, entitaet, source_id)
    for key, path in list(index.items()):
        if key in observed_keys:
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        deleted.append(data["id"])
        path.unlink()
        del index[key]
    return deleted


def load_last_seen(instance_dir: Path) -> dict[str, str]:
    path = instance_dir / LAST_SEEN_PATH
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(k): str(v) for k, v in data.items()}


def write_last_seen(instance_dir: Path, data: dict[str, str]) -> None:
    path = instance_dir / LAST_SEEN_PATH
    write_json(path, dict(data))


def load_entities(instance_dir: Path) -> list[dict[str, Any]]:
    last_seen = load_last_seen(instance_dir)
    data_dir = instance_dir / "data"
    if not data_dir.is_dir():
        return []

    entities: list[dict[str, Any]] = []
    for path in sorted(data_dir.rglob("*.json")):
        entity = json.loads(path.read_text(encoding="utf-8"))
        key = entity.get("external_id")
        entity["last_seen"] = last_seen.get(key) if isinstance(key, str) else None
        entities.append(entity)
    return entities
