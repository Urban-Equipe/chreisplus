from __future__ import annotations

from pathlib import Path

FOLDER = {
    "treffpunkt": "treffpunkte",
    "aktivitaet": "aktivitaeten",
    "ressource": "ressourcen",
    "organisation": "organisationen",
}


def entity_path(
    instance_dir: Path, entitaet: str, source_id: str, entity_id: str
) -> Path:
    folder = FOLDER[entitaet]
    if entitaet == "organisation":
        return instance_dir / "data" / folder / f"{source_id}.json"
    return instance_dir / "data" / folder / source_id / f"{entity_id}.json"


def source_dir(instance_dir: Path, entitaet: str, source_id: str) -> Path:
    folder = FOLDER[entitaet]
    if entitaet == "organisation":
        return instance_dir / "data" / folder
    return instance_dir / "data" / folder / source_id
