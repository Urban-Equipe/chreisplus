from __future__ import annotations

import json
from pathlib import Path

from chreisplus.store.serialize import dumps, write_json
from chreisplus.transform.dedup import Cluster

MEMBERS_PATH = Path("state") / "dedup-members.json"
CLUSTERS_PATH = Path("state") / "dedup-clusters.json"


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


def put_member(members: dict[str, dict], doc: dict) -> None:
    key = doc["external_id"]
    existing = members.get(key)
    to_store = dict(doc)
    if existing is not None:
        to_store["id"] = existing["id"]
        to_store["slug"] = existing["slug"]
        to_store["first_seen"] = existing["first_seen"]
    members[key] = to_store


def drop_source_members(members: dict[str, dict], source_id: str, observed: set[str]) -> None:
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
