from __future__ import annotations

from pathlib import Path

import yaml

from chreisplus.register.models import Source
from chreisplus.transform.validate import validate_quelle


def load_quelle_file(path: Path) -> Source:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"{path}: expected mapping, got {type(raw).__name__}")
    errors = validate_quelle(raw)
    if errors:
        raise ValueError(f"{path}: {'; '.join(errors)}")
    return Source(
        id=raw["id"],
        name=raw["name"],
        organisation=raw["organisation"],
        adapter=raw["adapter"],
        url=raw["url"],
        frequenz=raw["frequenz"],
        entitaet=raw["entitaet"],
        external_id_path=raw["external_id"],
        mapping=raw["mapping"],
        kategorien_mapping=raw.get("kategorien_mapping"),
        defaults=raw.get("defaults"),
        lizenz=raw["lizenz"],
        bildrechte=raw["bildrechte"],
        aktiv=raw["aktiv"],
        item_selector=raw.get("item_selector"),
        selectors=raw.get("selectors"),
        pagination=raw.get("pagination"),
    )


def load_register(instance_dir: Path) -> list[Source]:
    return [load_quelle_file(p) for p in sorted(instance_dir.glob("quellen/*.yml"))]
