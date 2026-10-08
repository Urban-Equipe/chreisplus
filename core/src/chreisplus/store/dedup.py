from __future__ import annotations

import json
from pathlib import Path

from chreisplus.geo.quartier import assign_quartier
from chreisplus.report import alert
from chreisplus.store.identity import PREFIX
from chreisplus.store.paths import entity_path
from chreisplus.store.serialize import write_json
from chreisplus.transform.dedup import (
    Cluster,
    cluster_documents,
    merge_documents,
    remap_treffpunkt_ids,
)
from chreisplus.transform.validate import validate_entity

MEMBERS_PATH = Path("state") / "dedup-members.json"
CLUSTERS_PATH = Path("state") / "dedup-clusters.json"
_PREFIX_TO_ENTITAET = {prefix: entitaet for entitaet, prefix in PREFIX.items()}
_PUBLISH_SKIP = frozenset({"last_seen", "entitaet"})
_QUARTIER_TYPES = frozenset({"treffpunkt", "aktivitaet"})


def load_members(instance_dir: Path) -> dict[str, dict]:
    path = instance_dir / MEMBERS_PATH
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return {}
    return {str(k): v for k, v in data.items() if isinstance(v, dict)}


def write_members(instance_dir: Path, data: dict[str, dict]) -> None:
    write_json(instance_dir / MEMBERS_PATH, dict(sorted(data.items())))


def _id_prefix(doc: dict) -> str | None:
    entity_id = doc.get("id")
    if not isinstance(entity_id, str):
        return None
    prefix, sep, rest = entity_id.partition("_")
    if not sep or not prefix or not rest:
        return None
    return prefix


def put_member(
    members: dict[str, dict],
    doc: dict,
    existing: dict | None = None,
) -> None:
    key = doc["external_id"]
    freeze_from = members.get(key)
    if freeze_from is None and isinstance(existing, dict):
        freeze_from = existing
    to_store = dict(doc)
    # A source that changes entity type gets a new id. Freezing the old one
    # would republish the new body under the previous folder.
    if freeze_from is not None and _id_prefix(freeze_from) == _id_prefix(doc):
        to_store["id"] = freeze_from["id"]
        to_store["slug"] = freeze_from["slug"]
        to_store["first_seen"] = freeze_from["first_seen"]
    members[key] = to_store


def drop_source_members(
    members: dict[str, dict], source_id: str, observed: set[str]
) -> None:
    for key in list(members):
        doc = members[key]
        if doc.get("source") == source_id and key not in observed:
            del members[key]


def cluster_to_row(cluster: Cluster, survivor_id: str) -> dict:
    return {
        "id": survivor_id,
        "entitaet": cluster.entitaet,
        "survivor_external_id": cluster.survivor_external_id,
        "members": list(cluster.members),
        "status": cluster.status,
    }


def load_cluster_rows(instance_dir: Path) -> list[dict]:
    path = instance_dir / CLUSTERS_PATH
    if not path.is_file():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    clusters = data.get("clusters") if isinstance(data, dict) else None
    if not isinstance(clusters, list):
        return []
    return [row for row in clusters if isinstance(row, dict)]


def write_cluster_rows(instance_dir: Path, rows: list[dict]) -> None:
    ordered = sorted(rows, key=lambda row: str(row.get("id", "")))
    write_json(instance_dir / CLUSTERS_PATH, {"clusters": ordered})


def non_survivor_ids(rows: list[dict]) -> set[str]:
    out: set[str] = set()
    for row in rows:
        survivor = row.get("survivor_external_id")
        members = row.get("members")
        if not isinstance(survivor, str) or not isinstance(members, list):
            continue
        for member in members:
            if isinstance(member, str) and member != survivor:
                out.add(member)
    return out


def _entitaet_of(doc: dict) -> str | None:
    raw = doc.get("entitaet")
    if isinstance(raw, str) and raw:
        return raw
    entity_id = doc.get("id")
    if not isinstance(entity_id, str) or "_" not in entity_id:
        return None
    return _PREFIX_TO_ENTITAET.get(entity_id.split("_", 1)[0])


def _publishable(doc: dict) -> dict:
    return {key: value for key, value in doc.items() if key not in _PUBLISH_SKIP}


def _doc_path(instance_dir: Path, doc: dict) -> Path | None:
    entitaet = _entitaet_of(doc)
    source_id = doc.get("source")
    entity_id = doc.get("id")
    if (
        not isinstance(entitaet, str)
        or not isinstance(source_id, str)
        or not isinstance(entity_id, str)
    ):
        return None
    return entity_path(instance_dir, entitaet, source_id, entity_id)


def _unlink_if_present(path: Path | None) -> None:
    if path is not None and path.is_file():
        path.unlink()


def _republish_missing_members(
    instance_dir: Path,
    cluster: Cluster,
    by_ext: dict[str, dict],
) -> None:
    for key in cluster.members:
        doc = by_ext.get(key)
        if doc is None or doc.get("manuell_bearbeitet") is True:
            continue
        path = _doc_path(instance_dir, doc)
        if path is not None and not path.is_file():
            write_json(path, _publishable(doc))


def _apply_quartier(doc: dict, entitaet: str, geojson: Path) -> None:
    if entitaet not in _QUARTIER_TYPES:
        return
    quartier, kreis, ausserhalb = assign_quartier(
        doc.get("lat"), doc.get("lon"), geojson
    )
    doc["quartier"] = quartier
    doc["kreis"] = kreis
    doc["ausserhalb_perimeter"] = ausserhalb


def _cluster_last_seen(
    cluster: Cluster, members: dict[str, dict], last_seen: dict[str, str]
) -> None:
    values: list[str] = []
    for key in cluster.members:
        if key in last_seen:
            values.append(last_seen[key])
            continue
        doc = members.get(key)
        if doc is None:
            continue
        value = doc.get("last_seen")
        if isinstance(value, str):
            values.append(value)
    if values:
        last_seen[cluster.survivor_external_id] = max(values)


def apply_dedup(
    instance_dir: Path,
    members: dict[str, dict],
    *,
    dry_run: bool,
    last_seen: dict[str, str],
    allowed_kategorien: set[str],
    hold_published: set[str] | None = None,
) -> tuple[dict, list[dict]]:
    docs = list(members.values())
    for doc in docs:
        inferred = _entitaet_of(doc)
        if inferred is not None:
            doc["entitaet"] = inferred

    treffpunkte = [doc for doc in docs if doc.get("entitaet") == "treffpunkt"]
    clusters = list(cluster_documents(treffpunkte))
    remap_treffpunkt_ids(docs, clusters)
    treffpunkte_by_id = {
        str(doc["id"]): doc for doc in treffpunkte if isinstance(doc.get("id"), str)
    }
    for entitaet in ("aktivitaet", "ressource"):
        group = [doc for doc in docs if doc.get("entitaet") == entitaet]
        clusters.extend(cluster_documents(group, treffpunkte_by_id=treffpunkte_by_id))

    by_ext = {
        str(doc["external_id"]): doc
        for doc in docs
        if isinstance(doc.get("external_id"), str)
    }
    geojson = instance_dir / "geo" / "quartiere.geojson"
    alerts: list[dict] = []
    rows: list[dict] = []
    claimed: set[str] = set()
    leave_alone: set[str] = set(hold_published or ())
    merged_clusters = 0
    merged_members = 0
    suppressed_manual = 0

    for cluster in clusters:
        survivor = by_ext.get(cluster.survivor_external_id)
        if survivor is None:
            continue
        row = cluster_to_row(cluster, str(survivor["id"]))
        if cluster.status == "suppressed_manual":
            suppressed_manual += 1
            claimed.update(cluster.members)
            rows.append(row)
            autos = [
                key
                for key in cluster.members
                if by_ext.get(key, {}).get("manuell_bearbeitet") is not True
            ]
            manuals = [
                key
                for key in cluster.members
                if by_ext.get(key, {}).get("manuell_bearbeitet") is True
            ]
            alerts.append(
                alert(
                    "dedup_suppressed_manual",
                    "warn",
                    external_id=autos,
                    manual_external_id=manuals,
                )
            )
            if not dry_run:
                for key in autos:
                    _unlink_if_present(_doc_path(instance_dir, by_ext[key]))
            continue

        others = [
            by_ext[key]
            for key in cluster.members
            if key != cluster.survivor_external_id and key in by_ext
        ]
        try:
            merged = merge_documents(survivor, others)
            _apply_quartier(merged, cluster.entitaet, geojson)
            publishable = _publishable(merged)
            errors = validate_entity(publishable, cluster.entitaet, allowed_kategorien)
        except Exception as exc:  # noqa: BLE001 — fail closed, keep pre-pass files
            alerts.append(
                alert(
                    "dedup_merge_invalid",
                    "alert",
                    external_id=cluster.survivor_external_id,
                    message=str(exc),
                )
            )
            leave_alone.update(cluster.members)
            if not dry_run:
                _republish_missing_members(instance_dir, cluster, by_ext)
            continue
        if errors:
            alerts.append(
                alert(
                    "dedup_merge_invalid",
                    "alert",
                    external_id=cluster.survivor_external_id,
                    message="; ".join(errors),
                )
            )
            leave_alone.update(cluster.members)
            if not dry_run:
                _republish_missing_members(instance_dir, cluster, by_ext)
            continue

        merged_clusters += 1
        merged_members += len(cluster.members)
        claimed.update(cluster.members)
        rows.append(row)
        if not dry_run:
            _cluster_last_seen(cluster, members, last_seen)
            path = _doc_path(instance_dir, survivor)
            if path is not None:
                write_json(path, publishable)
            for key in cluster.members:
                if key == cluster.survivor_external_id:
                    continue
                _unlink_if_present(_doc_path(instance_dir, by_ext[key]))

    if not dry_run:
        for key, doc in members.items():
            if (
                key in claimed
                or key in leave_alone
                or doc.get("manuell_bearbeitet") is True
            ):
                continue
            path = _doc_path(instance_dir, doc)
            if path is None:
                continue
            write_json(path, _publishable(doc))
        write_cluster_rows(instance_dir, rows)

    return (
        {
            "clusters": merged_clusters,
            "merged_members": merged_members,
            "suppressed_manual": suppressed_manual,
        },
        alerts,
    )
