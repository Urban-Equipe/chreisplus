from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from chreisplus.geo.quartier import assign_quartier
from chreisplus.register.models import Source
from chreisplus.store.identity import assign_id_and_slug, upsert_key
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.mapping import get_by_dotted_path, map_record
from chreisplus.transform.normalize import normalize
from chreisplus.transform.validate import validate_entity


@dataclass
class TransformError:
    external_id: str | None
    fields: list[str]
    message: str


def transform_record(
    raw: dict,
    source: Source,
    instance_dir: Path,
    *,
    now_iso: str,
) -> dict | TransformError:
    raw_external_id = get_by_dotted_path(raw, source.external_id_path)
    external_id: str | None = None
    if raw_external_id is not None:
        text = str(raw_external_id).strip()
        if text:
            external_id = upsert_key(source.id, text)

    doc = map_record(raw, source)
    if doc.get("kategorien") is None and source.defaults:
        cats = source.defaults.get("kategorien")
        if cats is not None:
            doc["kategorien"] = cats

    doc = normalize(doc)

    quartier, kreis, ausserhalb = assign_quartier(
        doc.get("lat"),
        doc.get("lon"),
        instance_dir / "geo" / "quartiere.geojson",
    )
    if source.entitaet in {"treffpunkt", "aktivitaet"}:
        doc["quartier"] = quartier
        doc["kreis"] = kreis
        doc["ausserhalb_perimeter"] = ausserhalb

    doc["source"] = source.id
    doc["source_url"] = source.url
    doc["lizenz"] = source.lizenz
    doc["first_seen"] = now_iso
    doc["manuell_bearbeitet"] = False

    if external_id is not None:
        doc["external_id"] = external_id
        titel = doc.get("titel")
        label = ""
        if isinstance(titel, dict):
            label = str(titel.get("de") or "")
        elif isinstance(titel, str):
            label = titel
        if source.entitaet == "organisation":
            name = doc.get("name")
            if isinstance(name, str) and name.strip():
                label = name
        mapping_slug = doc.get("slug") if isinstance(doc.get("slug"), str) else None
        entity_id, slug = assign_id_and_slug(
            source.entitaet,
            label,
            external_id,
            mapping_slug,
        )
        doc["id"] = entity_id
        doc["slug"] = slug

    errors = validate_entity(doc, source.entitaet, load_kategorien(instance_dir))
    if errors:
        return TransformError(
            external_id=external_id,
            fields=errors,
            message="; ".join(errors),
        )
    return doc
