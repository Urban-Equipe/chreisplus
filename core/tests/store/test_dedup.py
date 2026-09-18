from pathlib import Path

from chreisplus.store.dedup import (
    load_cluster_rows,
    load_members,
    non_survivor_ids,
    put_member,
    write_cluster_rows,
    write_members,
)
from chreisplus.store.serialize import dumps


def test_members_roundtrip_and_freeze(tmp_path: Path):
    first = {
        "id": "tp_a",
        "external_id": "src-a:1",
        "slug": "a",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "titel": {"de": "A"},
    }
    members: dict[str, dict] = {}
    put_member(members, first)
    later = dict(first)
    later["id"] = "tp_changed"
    later["slug"] = "changed"
    later["first_seen"] = "2026-02-01T00:00:00+01:00"
    later["titel"] = {"de": "A2"}
    put_member(members, later)
    write_members(tmp_path, members)
    loaded = load_members(tmp_path)
    assert loaded["src-a:1"]["id"] == "tp_a"
    assert loaded["src-a:1"]["first_seen"] == "2026-01-01T00:00:00+01:00"
    assert loaded["src-a:1"]["titel"] == {"de": "A2"}
    text = (tmp_path / "state" / "dedup-members.json").read_text(encoding="utf-8")
    assert text == dumps(loaded)


def test_cluster_rows_roundtrip(tmp_path: Path):
    rows = [
        {
            "id": "tp_a",
            "entitaet": "treffpunkt",
            "survivor_external_id": "src-a:1",
            "members": ["src-a:1", "src-b:9"],
            "status": "merged",
        }
    ]
    assert non_survivor_ids(rows) == {"src-b:9"}
    write_cluster_rows(tmp_path, rows)
    loaded = load_cluster_rows(tmp_path)
    assert loaded == rows
    text = (tmp_path / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    assert text == dumps({"clusters": rows})
