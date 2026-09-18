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
