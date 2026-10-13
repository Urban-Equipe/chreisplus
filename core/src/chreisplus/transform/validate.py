from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import jsonschema

SCHEMAS_DIR = Path(__file__).resolve().parents[3] / "schemas"
_ENTITY_FILES = {
    "treffpunkt": "treffpunkt.json",
    "aktivitaet": "aktivitaet.json",
    "ressource": "ressource.json",
    "organisation": "organisation.json",
}


def _load_schema(name: str) -> dict[str, Any]:
    return json.loads((SCHEMAS_DIR / name).read_text(encoding="utf-8"))


def validate_entity(
    doc: dict[str, Any], entitaet: str, allowed_kategorien: set[str]
) -> list[str]:
    schema = _load_schema(_ENTITY_FILES[entitaet])
    validator = jsonschema.Draft202012Validator(schema)
    errors = [e.message for e in validator.iter_errors(doc)]
    if entitaet == "aktivitaet":
        if doc.get("start") is None and doc.get("wiederholung") is None:
            errors.append("start or wiederholung must be set")
        if (
            doc.get("treffpunkt_id") is None
            and doc.get("organisation_id") is None
            and doc.get("weblokalisierung") is None
        ):
            errors.append(
                "treffpunkt_id, organisation_id, or weblokalisierung must be set"
            )
    if entitaet == "ressource":
        tid = doc.get("treffpunkt_id")
        lat, lon = doc.get("lat"), doc.get("lon")
        has_tp = isinstance(tid, str) and tid.strip() != ""
        has_geo = isinstance(lat, (int, float)) and isinstance(lon, (int, float))
        if not has_tp and not has_geo:
            errors.append("treffpunkt_id or lat+lon must be set")
    cats = doc.get("kategorien")
    if isinstance(cats, list):
        for c in cats:
            if c not in allowed_kategorien:
                errors.append(f"unknown kategorie {c!r}")
    return errors


def _schema_error(error: jsonschema.ValidationError) -> str:
    path = ".".join(str(part) for part in error.absolute_path)
    if not path:
        return error.message
    return f"{path}: {error.message}"


def validate_quelle(doc: dict[str, Any]) -> list[str]:
    validator = jsonschema.Draft202012Validator(_load_schema("quelle.json"))
    return [_schema_error(e) for e in validator.iter_errors(doc)]
