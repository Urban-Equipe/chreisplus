import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

from chreisplus.runner import run
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.validate import validate_entity, validate_quelle

CORE = Path(__file__).resolve().parents[1]
REPO = CORE.parent
FIXTURES = CORE / "fixtures"
QUELLE = REPO / "instance-zuerich" / "quellen" / "stadt-zuerich-mitwirken.yml"
QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
NOW = datetime(2026, 9, 15, 12, 0, tzinfo=timezone(timedelta(hours=2)))

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
}

LIVE_URL = "url: https://mitwirken.stadt-zuerich.ch/meetings"
LIVE_GRAPHQL_URL = "graphql_url: https://mitwirken.stadt-zuerich.ch/api"
FILE_URL = "url: file:mitwirken-api.json"


def offline_quelle() -> str:
    text = QUELLE.read_text(encoding="utf-8")
    assert LIVE_URL in text
    text = text.replace(LIVE_URL, FILE_URL, 1)
    return text.replace(LIVE_GRAPHQL_URL + "\n", "")


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(REPO / "instance-zuerich" / "kategorien.yml", instance)
    shutil.copy2(QUARTIERE, instance / "geo" / "quartiere.geojson")
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "stadt-zuerich-mitwirken.yml").write_text(
        offline_quelle(), encoding="utf-8"
    )
    return instance, fixtures


def tree_bytes(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def load_docs(instance: Path) -> dict[str, dict]:
    folder = instance / "data" / "aktivitaeten" / "stadt-zuerich-mitwirken"
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def test_offline_mitwirken_writes_valid_activities_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    src = next(
        item for item in report["sources"] if item["id"] == "stadt-zuerich-mitwirken"
    )
    assert src["status"] == "ok", src
    docs = load_docs(instance)
    assert set(docs) == {
        "stadt-zuerich-mitwirken:1169",
        "stadt-zuerich-mitwirken:1143",
        "stadt-zuerich-mitwirken:999",
    }

    stand = docs["stadt-zuerich-mitwirken:1169"]
    assert stand["titel"] == {"de": "Mitwirkungsstand"}
    assert stand["beschreibung"] == {
        "de": "Rethinking the Zurich-West open space concept!\nKommt vorbei."
    }
    assert "<p>" not in stand["beschreibung"]["de"]
    assert stand["start"] == "2026-09-15T12:00:00+02:00"
    assert stand["ende"] == "2026-09-16T19:00:00+02:00"
    assert stand["adresse"] == "Schiffbauplatz, Zürich, Zürich, Schweiz"
    assert stand["weblokalisierung"].endswith("/meetings/1169")
    assert stand["kategorien"] == ["machen"]
    assert stand["lizenz"] == "cc-by-sa"
    assert stand["lat"] == 47.3885442
    assert stand["lon"] == 8.5196883

    voting = docs["stadt-zuerich-mitwirken:1143"]
    assert voting["titel"] == {"de": "Projekt-Voting"}
    assert voting["lat"] is None
    assert voting["lon"] is None
    assert voting["weblokalisierung"]

    nullinsel = docs["stadt-zuerich-mitwirken:999"]
    assert nullinsel["lat"] is None
    assert nullinsel["lon"] is None

    allowed = load_kategorien(instance)
    data = instance / "data"
    for path in data.rglob("*.json"):
        folder = path.relative_to(data).parts[0]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, FOLDER_TO_ENTITAET[folder], allowed) == [], path
    raw = yaml.safe_load(
        (instance / "quellen" / "stadt-zuerich-mitwirken.yml").read_text(
            encoding="utf-8"
        )
    )
    assert validate_quelle(raw) == []

    before = tree_bytes(data)
    second_code, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(days=1),
    )
    assert second_code == 0, second_report
    assert tree_bytes(data) == before
