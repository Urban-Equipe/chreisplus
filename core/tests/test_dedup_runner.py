import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from chreisplus.runner import run

CORE = Path(__file__).resolve().parents[1]
BEISPIEL = CORE / "beispiel-stadt"
FIXTURES = CORE / "fixtures"
NOW = datetime(2026, 8, 28, 12, 0, tzinfo=timezone(timedelta(hours=2)))
LATER = NOW + timedelta(days=1)

PARK_YML = """\
id: {sid}
name: Park {sid}
organisation:
  name: Test Org
  website: https://example.org
adapter: rest
url: file:dedup/{sid}.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
  adresse: address
  lat: lat
  lon: lon
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def copy_instance(tmp_path: Path) -> Path:
    def ignore(directory: str, names: list[str]) -> list[str]:
        parts = Path(directory).parts
        if "data" in parts or "state" in parts:
            return [n for n in names if n.endswith(".json")]
        return []

    return shutil.copytree(BEISPIEL, tmp_path / "inst", ignore=ignore)


def add_park_sources(instance: Path) -> None:
    quellen = instance / "quellen"
    (quellen / "park-a.yml").write_text(PARK_YML.format(sid="park-a"), encoding="utf-8")
    (quellen / "park-b.yml").write_text(PARK_YML.format(sid="park-b"), encoding="utf-8")


def test_beispiel_stadt_reports_zero_clusters(tmp_path: Path):
    instance = copy_instance(tmp_path)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"] == {
        "clusters": 0,
        "merged_members": 0,
        "suppressed_manual": 0,
    }


def test_overlapping_sources_merge_and_second_run_empty_data_diff(tmp_path: Path):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    assert report["dedup"]["merged_members"] == 2
    data = instance / "data"
    park_files = {
        src: list((data / "treffpunkte" / src).glob("*.json"))
        for src in ("park-a", "park-b")
    }
    nonempty = [src for src, files in park_files.items() if files]
    assert len(nonempty) == 1
    assert len(park_files[nonempty[0]]) == 1
    merged = json.loads(park_files[nonempty[0]][0].read_text(encoding="utf-8"))
    assert len(merged["quellen"]) == 2
    before = {p: p.read_bytes() for p in data.rglob("*.json")}
    _, second = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=LATER
    )
    after = {p: p.read_bytes() for p in data.rglob("*.json")}
    assert before == after
    assert second["dedup"]["clusters"] == 1


def test_snapshot_freeze_uses_published_file_when_members_json_missing(
    tmp_path: Path,
):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    fixtures = tmp_path / "fixtures"
    shutil.copytree(FIXTURES, fixtures)
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    data = instance / "data"
    before_files = sorted(p.relative_to(instance) for p in data.rglob("*.json"))
    first_seen_by_path = {
        rel: json.loads((instance / rel).read_text(encoding="utf-8"))["first_seen"]
        for rel in before_files
    }
    clusters = json.loads(
        (instance / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    )
    survivor_key = clusters["clusters"][0]["survivor_external_id"]
    survivor_source = survivor_key.split(":", 1)[0]
    fixture_path = fixtures / "dedup" / f"{survivor_source}.json"
    payload = json.loads(fixture_path.read_text(encoding="utf-8"))
    payload[0]["title"] = "Spielplatz Helen-Keller-Str."
    fixture_path.write_text(json.dumps(payload), encoding="utf-8")
    (instance / "state" / "dedup-members.json").unlink()
    _, second = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=LATER
    )
    assert second["dedup"]["clusters"] == 1
    after_files = sorted(p.relative_to(instance) for p in data.rglob("*.json"))
    assert after_files == before_files
    for rel in after_files:
        published = json.loads((instance / rel).read_text(encoding="utf-8"))
        assert published["first_seen"] == first_seen_by_path[rel]
    park_files = list((data / "treffpunkte" / survivor_source).glob("*.json"))
    assert len(park_files) == 1


def test_dry_run_does_not_write_members_or_clusters(tmp_path: Path):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    assert not (instance / "state" / "dedup-members.json").exists()
    assert not (instance / "state" / "dedup-clusters.json").exists()
    assert not any((instance / "data").rglob("*.json"))


def test_failed_transform_does_not_replace_unmerged_snapshot_with_merged_body(
    tmp_path: Path,
):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    fixtures = tmp_path / "fixtures"
    shutil.copytree(FIXTURES, fixtures)
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    members_path = instance / "state" / "dedup-members.json"
    clusters = json.loads(
        (instance / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    )
    survivor_key = clusters["clusters"][0]["survivor_external_id"]
    before = json.loads(members_path.read_text(encoding="utf-8"))
    assert "quellen" not in before[survivor_key]
    source_id = survivor_key.split(":", 1)[0]
    fixture_path = fixtures / "dedup" / f"{source_id}.json"
    payload = json.loads(fixture_path.read_text(encoding="utf-8"))
    del payload[0]["title"]
    fixture_path.write_text(json.dumps(payload), encoding="utf-8")
    _, second = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=LATER
    )
    assert any(
        error.get("external_id") == survivor_key
        for error in next(
            entry["errors"] for entry in second["sources"] if entry["id"] == source_id
        )
    )
    after = json.loads(members_path.read_text(encoding="utf-8"))
    assert "quellen" not in after[survivor_key]
    assert after[survivor_key] == before[survivor_key]


def test_failed_transform_does_not_seed_merged_body_when_members_missing(
    tmp_path: Path,
):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    fixtures = tmp_path / "fixtures"
    shutil.copytree(FIXTURES, fixtures)
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    clusters = json.loads(
        (instance / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    )
    survivor_key = clusters["clusters"][0]["survivor_external_id"]
    source_id = survivor_key.split(":", 1)[0]
    fixture_path = fixtures / "dedup" / f"{source_id}.json"
    payload = json.loads(fixture_path.read_text(encoding="utf-8"))
    del payload[0]["title"]
    fixture_path.write_text(json.dumps(payload), encoding="utf-8")
    (instance / "state" / "dedup-members.json").unlink()
    run(instance, fixtures_dir=fixtures, force=True, dry_run=False, now=LATER)
    after = json.loads(
        (instance / "state" / "dedup-members.json").read_text(encoding="utf-8")
    )
    assert survivor_key not in after or "quellen" not in after[survivor_key]


def test_split_with_failed_survivor_republishes_unmerged_without_quellen(
    tmp_path: Path,
):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    fixtures = tmp_path / "fixtures"
    shutil.copytree(FIXTURES, fixtures)
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    clusters = json.loads(
        (instance / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    )
    cluster = clusters["clusters"][0]
    survivor_key = cluster["survivor_external_id"]
    partner_key = next(key for key in cluster["members"] if key != survivor_key)
    survivor_source = survivor_key.split(":", 1)[0]
    partner_source = partner_key.split(":", 1)[0]
    survivor_fixture = fixtures / "dedup" / f"{survivor_source}.json"
    payload = json.loads(survivor_fixture.read_text(encoding="utf-8"))
    del payload[0]["title"]
    survivor_fixture.write_text(json.dumps(payload), encoding="utf-8")
    partner_fixture = fixtures / "dedup" / f"{partner_source}.json"
    partner_payload = json.loads(partner_fixture.read_text(encoding="utf-8"))
    partner_payload[0]["lon"] = 8.547
    partner_fixture.write_text(json.dumps(partner_payload), encoding="utf-8")
    run(instance, fixtures_dir=fixtures, force=True, dry_run=False, now=LATER)
    park_files = {
        src: list((instance / "data" / "treffpunkte" / src).glob("*.json"))
        for src in ("park-a", "park-b")
    }
    assert sum(len(files) for files in park_files.values()) == 2
    survivor_files = park_files[survivor_source]
    assert len(survivor_files) == 1
    survivor_doc = json.loads(survivor_files[0].read_text(encoding="utf-8"))
    assert "quellen" not in survivor_doc
