from __future__ import annotations

from pathlib import Path

import yaml


def load_kategorien(instance_dir: Path) -> set[str]:
    path = instance_dir / "kategorien.yml"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return set()
    return set(data.keys())
