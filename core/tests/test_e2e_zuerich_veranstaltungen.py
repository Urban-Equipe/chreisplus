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
QUELLE = REPO / "instance-zuerich" / "quellen" / "stadt-zuerich-veranstaltungen.yml"
QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
NOW = datetime(2026, 9, 23, 12, 0, tzinfo=timezone(timedelta(hours=2)))

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
}


def offline_quelle() -> str:
    raw = yaml.safe_load(QUELLE.read_text(encoding="utf-8"))
    raw["url"] = "file:stadt-zuerich-veranstaltungen.json"
    del raw["variants"]
    del raw["params"]
    del raw["zeitraum"]
    return yaml.safe_dump(raw, allow_unicode=True, sort_keys=False)


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(REPO / "instance-zuerich" / "kategorien.yml", instance)
    shutil.copy2(QUARTIERE, instance / "geo" / "quartiere.geojson")
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "stadt-zuerich-veranstaltungen.yml").write_text(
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
    folder = instance / "data" / "aktivitaeten" / "stadt-zuerich-veranstaltungen"
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def test_offline_veranstaltungen_writes_valid_activities_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    src = next(
        item
        for item in report["sources"]
        if item["id"] == "stadt-zuerich-veranstaltungen"
    )
    assert src["status"] == "ok", src
    docs = load_docs(instance)
    assert set(docs) == {
        "stadt-zuerich-veranstaltungen:/de/aktuell/serie-alpha.html",
        "stadt-zuerich-veranstaltungen:/de/aktuell/once-beta.html",
    }

    serie = docs["stadt-zuerich-veranstaltungen:/de/aktuell/serie-alpha.html"]
    assert serie["titel"] == {"de": "Serie Alpha"}
    assert serie["start"] is None
    assert serie["wiederholung"] == "mehrere Termine (2) · 23.09.2026–24.09.2026"
    assert serie["kategorien"] == ["lernen"]
    assert serie["weblokalisierung"].startswith("https://www.stadt-zuerich.ch/")
    assert serie["adresse"] is None

    once = docs["stadt-zuerich-veranstaltungen:/de/aktuell/once-beta.html"]
    assert once["titel"] == {"de": "Once Beta"}
    assert once["start"] == "2026-09-25T10:00:00+02:00"
    assert once["ende"] == "2026-09-25T11:00:00+02:00"
    assert once["wiederholung"] is None
    assert once["kategorien"] == ["treffen"]
    bilder = once["bilder"]
    assert bilder
    assert bilder[0]["bild_url"].startswith("/bilder/stadt-zuerich-veranstaltungen/")

    allowed = load_kategorien(instance)
    data = instance / "data"
    for path in data.rglob("*.json"):
        folder = path.relative_to(data).parts[0]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, FOLDER_TO_ENTITAET[folder], allowed) == [], path
    raw = yaml.safe_load(
        (instance / "quellen" / "stadt-zuerich-veranstaltungen.yml").read_text(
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
