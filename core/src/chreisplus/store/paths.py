from __future__ import annotations

from pathlib import Path

from chreisplus.store.identity import upsert_key

FOLDER = {
    "treffpunkt": "treffpunkte",
    "aktivitaet": "aktivitaeten",
    "ressource": "ressourcen",
    "organisation": "organisationen",
}


def is_register_organisation(external_id: str, source_id: str) -> bool:
    return external_id == upsert_key(source_id, source_id)


def entity_path(
    instance_dir: Path,
    entitaet: str,
    source_id: str,
    entity_id: str,
    *,
    external_id: str | None = None,
) -> Path:
    folder = FOLDER[entitaet]
    if entitaet == "organisation":
        if external_id is None or is_register_organisation(external_id, source_id):
            return instance_dir / "data" / folder / f"{source_id}.json"
        return instance_dir / "data" / folder / source_id / f"{entity_id}.json"
    return instance_dir / "data" / folder / source_id / f"{entity_id}.json"


def source_dir(instance_dir: Path, entitaet: str, source_id: str) -> Path:
    folder = FOLDER[entitaet]
    if entitaet == "organisation":
        return instance_dir / "data" / folder
    return instance_dir / "data" / folder / source_id
