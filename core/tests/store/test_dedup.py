import json
import shutil
from pathlib import Path

from chreisplus.store.dedup import (
    apply_dedup,
    load_cluster_rows,
    load_members,
    non_survivor_ids,
    put_member,
    write_cluster_rows,
    write_members,
)
from chreisplus.store.paths import entity_path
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


def test_put_member_freezes_from_published_file_when_map_empty():
    published = {
        "id": "tp_a",
        "external_id": "src-a:1",
        "slug": "a",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "titel": {"de": "Old"},
    }
    incoming = {
        "id": "tp_changed",
        "external_id": "src-a:1",
        "slug": "changed",
        "first_seen": "2026-02-01T00:00:00+01:00",
        "titel": {"de": "New"},
    }
    members: dict[str, dict] = {}
    put_member(members, incoming, existing=published)
    assert members["src-a:1"]["id"] == "tp_a"
    assert members["src-a:1"]["slug"] == "a"
    assert members["src-a:1"]["first_seen"] == "2026-01-01T00:00:00+01:00"
    assert members["src-a:1"]["titel"] == {"de": "New"}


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


CORE = Path(__file__).resolve().parents[2]
QUARTIERE = CORE / "beispiel-stadt" / "geo" / "quartiere.geojson"
ALLOWED = {"meet"}


def _instance(tmp_path: Path) -> Path:
    inst = tmp_path / "inst"
    (inst / "geo").mkdir(parents=True)
    shutil.copy(QUARTIERE, inst / "geo" / "quartiere.geojson")
    return inst


def _tp(
    *,
    source: str,
    ext: str,
    entity_id: str,
    titel: str,
    lat: float,
    lon: float,
    first_seen: str,
    beschreibung: str | None = None,
    manuell: bool = False,
    last_seen: str = "2026-09-01T00:00:00+02:00",
) -> dict:
    doc = {
        "id": entity_id,
        "external_id": f"{source}:{ext}",
        "slug": entity_id.removeprefix("tp_"),
        "source": source,
        "source_url": f"https://{source}.example/ds",
        "first_seen": first_seen,
        "last_seen": last_seen,
        "manuell_bearbeitet": manuell,
        "lizenz": "cc0",
        "titel": {"de": titel},
        "adresse": "Helen-Keller-Strasse 1",
        "lat": lat,
        "lon": lon,
        "kategorien": ["meet"],
        "ausserhalb_perimeter": False,
    }
    if beschreibung is not None:
        doc["beschreibung"] = {"de": beschreibung}
    return doc


def _ak(*, source: str, ext: str, entity_id: str, treffpunkt_id: str) -> dict:
    return {
        "id": entity_id,
        "external_id": f"{source}:{ext}",
        "slug": entity_id.removeprefix("ak_"),
        "source": source,
        "source_url": f"https://{source}.example/event",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "last_seen": "2026-09-01T00:00:00+02:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Offenes Spielen"},
        "kategorien": ["meet"],
        "start": "2026-09-18T15:00:00+02:00",
        "ende": "2026-09-18T16:00:00+02:00",
        "treffpunkt_id": treffpunkt_id,
    }


NEAR_A = _tp(
    source="src-a",
    ext="1",
    entity_id="tp_a",
    titel="Spielplatz Helen-Keller-Strasse",
    lat=47.3800,
    lon=8.5400,
    first_seen="2026-01-01T00:00:00+01:00",
    beschreibung="Schaukel",
)
NEAR_B = _tp(
    source="src-b",
    ext="9",
    entity_id="tp_b",
    titel="Spielplatz Helen Keller Strasse",
    lat=47.3803,
    lon=8.5400,
    first_seen="2026-02-01T00:00:00+01:00",
    beschreibung="Rutsche",
)
FAR_B = dict(NEAR_B)
FAR_B["lat"] = 47.3845


def test_nearby_pair_publishes_one_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, NEAR_B["external_id"]: NEAR_B}
    last_seen: dict[str, str] = {}
    report, alerts = apply_dedup(
        inst, members, dry_run=False, last_seen=last_seen, allowed_kategorien=ALLOWED
    )
    assert alerts == []
    assert report == {"clusters": 1, "merged_members": 2, "suppressed_manual": 0}
    survivor = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    loser = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    assert survivor.is_file()
    assert not loser.exists()
    data = json.loads(survivor.read_text(encoding="utf-8"))
    assert len(data["quellen"]) == 2
    assert "Schaukel" in data["beschreibung"]["de"]
    assert "Rutsche" in data["beschreibung"]["de"]
    assert last_seen["src-a:1"] == "2026-09-01T00:00:00+02:00"


def test_far_pair_keeps_two_files(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, FAR_B["external_id"]: FAR_B}
    report, _ = apply_dedup(
        inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED
    )
    assert report["clusters"] == 0
    a = json.loads(
        entity_path(inst, "treffpunkt", "src-a", "tp_a").read_text(encoding="utf-8")
    )
    b = json.loads(
        entity_path(inst, "treffpunkt", "src-b", "tp_b").read_text(encoding="utf-8")
    )
    assert "quellen" not in a
    assert "quellen" not in b


def test_manual_suppresses_auto_and_leaves_manual_bytes(tmp_path: Path):
    inst = _instance(tmp_path)
    manual = dict(NEAR_A)
    manual["manuell_bearbeitet"] = True
    auto_path = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    auto_path.parent.mkdir(parents=True, exist_ok=True)
    auto_path.write_text(dumps(NEAR_B), encoding="utf-8")
    manual_path = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    manual_path.parent.mkdir(parents=True, exist_ok=True)
    manual_path.write_text(dumps(manual), encoding="utf-8")
    before = manual_path.read_bytes()
    members = {manual["external_id"]: manual, NEAR_B["external_id"]: NEAR_B}
    report, alerts = apply_dedup(
        inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED
    )
    assert report["suppressed_manual"] == 1
    assert report["clusters"] == 0
    suppressed = next(a for a in alerts if a.get("kind") == "dedup_suppressed_manual")
    assert suppressed["external_id"] == [NEAR_B["external_id"]]
    assert suppressed["manual_external_id"] == [manual["external_id"]]
    assert manual_path.read_bytes() == before
    assert not auto_path.exists()


def test_split_does_not_leave_loser_prose_on_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: dict(NEAR_A), NEAR_B["external_id"]: dict(NEAR_B)}
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    members[FAR_B["external_id"]] = FAR_B
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    survivor = json.loads(
        entity_path(inst, "treffpunkt", "src-a", "tp_a").read_text(encoding="utf-8")
    )
    loser = json.loads(
        entity_path(inst, "treffpunkt", "src-b", "tp_b").read_text(encoding="utf-8")
    )
    assert "quellen" not in survivor
    assert "Rutsche" not in survivor.get("beschreibung", {}).get("de", "")
    assert loser["beschreibung"]["de"] == "Rutsche"


def test_aktivitaet_treffpunkt_id_remaps_to_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    activity = _ak(source="src-a", ext="evt", entity_id="ak_evt", treffpunkt_id="tp_b")
    members = {
        NEAR_A["external_id"]: NEAR_A,
        NEAR_B["external_id"]: NEAR_B,
        activity["external_id"]: activity,
    }
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    published = json.loads(
        entity_path(inst, "aktivitaet", "src-a", "ak_evt").read_text(encoding="utf-8")
    )
    assert published["treffpunkt_id"] == "tp_a"


def test_aktivitaet_treffpunkt_id_remaps_to_manual_not_unpublished_auto(
    tmp_path: Path,
):
    inst = _instance(tmp_path)
    auto = dict(NEAR_A)
    manual = dict(NEAR_B)
    manual["manuell_bearbeitet"] = True
    auto_path = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    manual_path = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    auto_path.parent.mkdir(parents=True, exist_ok=True)
    manual_path.parent.mkdir(parents=True, exist_ok=True)
    auto_path.write_text(dumps(auto), encoding="utf-8")
    manual_path.write_text(dumps(manual), encoding="utf-8")
    at_manual = _ak(source="src-a", ext="evt", entity_id="ak_evt", treffpunkt_id="tp_b")
    at_auto = _ak(source="src-a", ext="auto", entity_id="ak_auto", treffpunkt_id="tp_a")
    at_manual["titel"] = {"de": "Spielnachmittag"}
    at_auto["titel"] = {"de": "Offenes Turnen"}
    members = {
        auto["external_id"]: auto,
        manual["external_id"]: manual,
        at_manual["external_id"]: at_manual,
        at_auto["external_id"]: at_auto,
    }
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    published_manual = json.loads(
        entity_path(inst, "aktivitaet", "src-a", "ak_evt").read_text(encoding="utf-8")
    )
    published_auto = json.loads(
        entity_path(inst, "aktivitaet", "src-a", "ak_auto").read_text(encoding="utf-8")
    )
    assert published_manual["treffpunkt_id"] == "tp_b"
    assert published_auto["treffpunkt_id"] == "tp_b"
    assert not entity_path(inst, "treffpunkt", "src-a", "tp_a").exists()
    assert entity_path(inst, "treffpunkt", "src-b", "tp_b").is_file()


def test_invalid_merge_does_not_delete_losers_or_publish_merge(tmp_path: Path):
    inst = _instance(tmp_path)
    invalid_a = dict(NEAR_A)
    invalid_a["kategorien"] = ["not-a-category"]
    invalid_b = dict(NEAR_B)
    invalid_b["kategorien"] = ["not-a-category"]
    survivor = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    loser = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    survivor.parent.mkdir(parents=True, exist_ok=True)
    loser.parent.mkdir(parents=True, exist_ok=True)
    survivor.write_text(dumps(invalid_a), encoding="utf-8")
    loser.write_text(dumps(invalid_b), encoding="utf-8")
    before_a = survivor.read_bytes()
    before_b = loser.read_bytes()
    members = {
        invalid_a["external_id"]: invalid_a,
        invalid_b["external_id"]: invalid_b,
    }
    report, alerts = apply_dedup(
        inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED
    )
    assert report["clusters"] == 0
    assert any(a.get("kind") == "dedup_merge_invalid" for a in alerts)
    assert survivor.read_bytes() == before_a
    assert loser.read_bytes() == before_b
    assert "quellen" not in json.loads(survivor.read_text(encoding="utf-8"))


def test_invalid_merge_republishes_missing_clustered_loser(tmp_path: Path):
    inst = _instance(tmp_path)
    auto_a = dict(NEAR_A)
    auto_b = dict(NEAR_B)
    members = {auto_a["external_id"]: auto_a, auto_b["external_id"]: auto_b}
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    survivor = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    loser = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    assert not loser.exists()
    survivor.write_text(
        dumps({key: value for key, value in auto_a.items() if key != "last_seen"}),
        encoding="utf-8",
    )
    invalid_a = dict(auto_a)
    invalid_b = dict(auto_b)
    invalid_a["kategorien"] = ["not-a-category"]
    invalid_b["kategorien"] = ["not-a-category"]
    report, alerts = apply_dedup(
        inst,
        {
            invalid_a["external_id"]: invalid_a,
            invalid_b["external_id"]: invalid_b,
        },
        dry_run=False,
        last_seen={},
        allowed_kategorien=ALLOWED,
    )
    assert report["clusters"] == 0
    assert any(a.get("kind") == "dedup_merge_invalid" for a in alerts)
    published_a = json.loads(survivor.read_text(encoding="utf-8"))
    published_b = json.loads(loser.read_text(encoding="utf-8"))
    assert "quellen" not in published_a
    assert "quellen" not in published_b
    assert published_b["id"] == "tp_b"
    assert published_b["beschreibung"]["de"] == "Rutsche"


def test_dry_run_writes_nothing(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, NEAR_B["external_id"]: NEAR_B}
    apply_dedup(inst, members, dry_run=True, last_seen={}, allowed_kategorien=ALLOWED)
    assert not (inst / "data").exists()
    assert not (inst / "state" / "dedup-clusters.json").exists()
