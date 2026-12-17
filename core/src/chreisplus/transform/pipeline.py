from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from chreisplus.geo.geocode import (
    Geocoder,
    GeoLookup,
    apply_geocode,
    fold_address_text,
    parse_address,
)
from chreisplus.geo.quartier import assign_quartier, point_inside_quartier
from chreisplus.issues import RecordIssue
from chreisplus.register.models import Source
from chreisplus.store.identity import assign_id_and_slug, upsert_key
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.kategorien_map import apply_kategorien_mapping
from chreisplus.transform.mapping import get_by_dotted_path, map_record
from chreisplus.transform.normalize import normalize
from chreisplus.transform.source_geo import prepare_source_geo
from chreisplus.transform.termine import (
    TerminError,
    apply_occurrences,
    apply_termine,
    as_local_iso,
)
from chreisplus.transform.treffpunkt_ref import gz_slug_from_url, treffpunkt_id_from_url
from chreisplus.transform.validate import validate_entity
from chreisplus.transform.zielgruppen_map import apply_zielgruppen_mapping

# Raw fields the date step reads directly, not through the mapping.
DATE_RAW_KEYS = ("termine_html", "nextdate2", "nextdate", "karte_datum", "zeit")

_ZURICH = ZoneInfo("Europe/Zurich")


_GZ_LONG_NAME = re.compile(r"\bgemeinschaftszentrum\b")


def _elsewhere(
    adresse: object, gz_slug: str | None, gz_adresse: str | None = None
) -> bool:
    """True when a record's own address is not the GZ its URL belongs to.

    "GZ Heuried, Döltschiweg 130", "Gemeinschaftszentrum Heuried" and the GZ's
    own street and number are the GZ itself; "Gesundheitszentrum Sydefädeli,
    Hönggerstrasse 119" on a GZ Wipkingen page is another venue, where linking
    the GZ as Treffpunkt would send people to the wrong place.
    """
    if not isinstance(adresse, str) or not adresse.strip() or not gz_slug:
        return False
    name = gz_slug.removeprefix("gz-").replace("-", " ")
    folded = _GZ_LONG_NAME.sub("gz", fold_address_text(adresse).replace("-", " "))
    if f"gz {name}" in folded:
        return False
    return not (gz_adresse and _same_street_number(adresse, gz_adresse))


def _same_street_number(left: str, right: str) -> bool:
    a, b = parse_address(left), parse_address(right)
    if not (a.street and a.number and b.street and b.number):
        return False
    return (fold_address_text(a.street), fold_address_text(a.number)) == (
        fold_address_text(b.street),
        fold_address_text(b.number),
    )


def _treffpunkt_adresse(instance_dir: Path, treffpunkt_id: str) -> str | None:
    """The stored address of a Treffpunkt, or None when it isn't stored here."""
    for path in (instance_dir / "data" / "treffpunkte").glob(f"*/{treffpunkt_id}.json"):
        try:
            adresse = json.loads(path.read_text(encoding="utf-8")).get("adresse")
        except (OSError, ValueError):
            continue
        if isinstance(adresse, str) and adresse.strip():
            return adresse
    return None


@dataclass
class TransformError:
    external_id: str | None
    fields: list[str]
    message: str


@dataclass(frozen=True)
class TransformOutcome:
    document: dict
    issues: tuple[RecordIssue, ...]
    geocode: GeoLookup | None = None


def transform_record(
    raw: dict,
    source: Source,
    instance_dir: Path,
    *,
    now_iso: str,
    geocoder: Geocoder | None = None,
    carried_termine: dict | None = None,
) -> TransformOutcome | TransformError:
    """Map, date, geocode and validate one raw record.

    ``carried_termine`` holds the stored start, ende and wiederholung for a
    record whose detail page was skipped this run although part of its date
    lives there; the record's own date fields are then incomplete.
    """
    raw_external_id = get_by_dotted_path(raw, source.external_id_path)
    external_id: str | None = None
    if raw_external_id is not None:
        text = str(raw_external_id).strip()
        if text:
            external_id = upsert_key(source.id, text)

    doc = map_record(raw, source)
    defaults = source.defaults.get("kategorien") if source.defaults else None
    if source.kategorien_mapping is not None:
        doc["kategorien"] = apply_kategorien_mapping(
            doc.get("kategorien"),
            source.kategorien_mapping,
            defaults,
        )
    elif doc.get("kategorien") is None and defaults is not None:
        doc["kategorien"] = defaults

    if doc.get("zielgruppen") is None:
        doc.pop("zielgruppen", None)
    if doc.get("zielgruppen") is not None or source.zielgruppen_mapping is not None:
        zielgruppen = apply_zielgruppen_mapping(
            doc.get("zielgruppen"),
            source.zielgruppen_mapping,
            (source.defaults or {}).get("zielgruppen"),
        )
        if zielgruppen:
            doc["zielgruppen"] = zielgruppen
        else:
            doc.pop("zielgruppen", None)

    if carried_termine is not None:
        for key in ("start", "ende", "wiederholung"):
            doc[key] = carried_termine.get(key)
    elif "occurrences" in raw:
        try:
            termine = apply_occurrences(raw.get("occurrences"))
        except TerminError as exc:
            return TransformError(
                external_id=external_id,
                fields=["start", "wiederholung"],
                message=str(exc),
            )
        doc["start"] = termine.start
        doc["ende"] = termine.ende
        doc["wiederholung"] = termine.wiederholung
    elif any(
        key in raw for key in ("termine_html", "nextdate2", "nextdate", "karte_datum")
    ):
        karte_datum = raw.get("karte_datum")
        zeit = raw.get("zeit")
        if isinstance(karte_datum, str) and isinstance(zeit, str) and zeit.strip():
            karte_datum = f"{karte_datum} {zeit.strip()}"
        try:
            termine = apply_termine(
                termine_html=raw.get("termine_html"),
                nextdate2=raw.get("nextdate2"),
                nextdate=raw.get("nextdate"),
                karte_datum=karte_datum,
                # dates without a year count from the run's own day in Zürich
                # (a run's now_iso is UTC, a day behind just after midnight)
                today=datetime.fromisoformat(now_iso).astimezone(_ZURICH).date(),
            )
        except TerminError as exc:
            return TransformError(
                external_id=external_id,
                fields=["start", "wiederholung"],
                message=str(exc),
            )
        doc["start"] = termine.start
        doc["ende"] = termine.ende
        doc["wiederholung"] = termine.wiederholung
    elif source.zeitzone:
        for key in ("start", "ende"):
            if doc.get(key):
                doc[key] = as_local_iso(doc[key], source.zeitzone)

    if source.entitaet == "aktivitaet" and doc.get("treffpunkt_id") is None:
        url = doc.get("weblokalisierung") or raw.get("url")
        if url:
            treffpunkt_id = treffpunkt_id_from_url(url)
            adresse = doc.get("adresse")
            if treffpunkt_id is not None and not _elsewhere(
                adresse,
                gz_slug_from_url(url),
                _treffpunkt_adresse(instance_dir, treffpunkt_id) if adresse else None,
            ):
                doc["treffpunkt_id"] = treffpunkt_id
    elif source.entitaet == "treffpunkt" and not doc.get("slug"):
        url = doc.get("weblokalisierung") or raw.get("url")
        if url:
            slug = gz_slug_from_url(url)
            if slug is not None:
                doc["slug"] = slug

    titel = doc.get("titel")
    if isinstance(titel, str):
        doc["titel"] = re.sub(r",\s*GZ\s+\S+$", "", titel).strip()

    doc = normalize(doc)
    if external_id is not None:
        doc["external_id"] = external_id
    geocode_issues: list[RecordIssue] = []
    lookup: GeoLookup | None = None
    doc, geocode_issues, lookup = apply_geocode(doc, source.entitaet, geocoder)
    polygons = instance_dir / "geo" / "quartiere.geojson"
    if (
        lookup is not None
        and lookup.kind == "ambiguous"
        and lookup.points
        and doc.get("lat") is None
        and doc.get("lon") is None
    ):
        inside = point_inside_quartier(lookup.points, polygons)
        if inside is not None:
            doc["lat"], doc["lon"] = inside
            geocode_issues = [
                issue for issue in geocode_issues if issue.kind != "geocode_ambiguous"
            ]
    if source.entitaet == "ressource":
        # The address only places the Ressource; its schema has no address.
        doc.pop("adresse", None)
    if source.entitaet in {"treffpunkt", "aktivitaet"}:
        doc.setdefault("lat", None)
        doc.setdefault("lon", None)
    issues: list[RecordIssue] = list(geocode_issues)
    if source.geo is not None:
        doc, geo_issues = prepare_source_geo(doc, source.geo)
        if any(issue.kind.startswith("geocode_") for issue in geocode_issues):
            geo_issues = [issue for issue in geo_issues if issue.kind != "geo_missing"]
        issues.extend(geo_issues)

    quartier, kreis, ausserhalb = assign_quartier(
        doc.get("lat"),
        doc.get("lon"),
        polygons,
    )
    if source.entitaet in {"treffpunkt", "aktivitaet"} or (
        source.entitaet in {"organisation", "ressource"} and doc.get("lat") is not None
    ):
        doc["quartier"] = quartier
        doc["kreis"] = kreis
        doc["ausserhalb_perimeter"] = ausserhalb

    doc["source"] = source.id
    doc["source_url"] = source.public_url or source.url
    doc["lizenz"] = source.lizenz
    doc["first_seen"] = now_iso
    doc["manuell_bearbeitet"] = False

    if external_id is not None:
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
    return TransformOutcome(document=doc, issues=tuple(issues), geocode=lookup)
