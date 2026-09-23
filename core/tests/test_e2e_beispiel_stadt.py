import json
import shutil
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

from chreisplus.runner import run
from chreisplus.store.canonical import load_entities
from chreisplus.store.serialize import dumps
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.validate import validate_entity, validate_quelle

CORE = Path(__file__).resolve().parents[1]
REPO = CORE.parent
BEISPIEL = CORE / "beispiel-stadt"
FIXTURES = CORE / "fixtures"
NOW = datetime(2026, 8, 28, 12, 0, tzinfo=timezone(timedelta(hours=2)))
LATER = NOW + timedelta(days=1)

OK_ADAPTERS = {"ics", "rss", "jsonld", "rest", "crawl"}
SOURCE_ADAPTER = {
    "kalender": "ics",
    "feed": "rss",
    "jsonld": "jsonld",
    "orte": "rest",
    "raeume": "rest",
    "programm": "crawl",
}

BROKEN_REST_YML = """\
id: crawl-src
name: Crawl
organisation:
  name: Crawl Org
adapter: rest
url: file:does-not-exist.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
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


def copy_fixtures(tmp_path: Path) -> Path:
    return shutil.copytree(FIXTURES, tmp_path / "fixtures")


def tree_bytes(root: Path) -> dict[str, bytes]:
    if not root.exists():
        return {}
    return {
        str(p.relative_to(root)): p.read_bytes()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def source_by_id(report: dict, source_id: str) -> dict | None:
    return next((s for s in report["sources"] if s["id"] == source_id), None)


def ok_adapters(report: dict) -> set[str]:
    return {
        SOURCE_ADAPTER[s["id"]]
        for s in report["sources"]
        if s["status"] == "ok" and s["id"] in SOURCE_ADAPTER
    }


def first_seen_by_path(data: Path) -> dict[Path, str]:
    return {
        p: json.loads(p.read_text(encoding="utf-8"))["first_seen"]
        for p in data.rglob("*.json")
    }


def test_force_run_writes_all_entity_types(tmp_path: Path):
    instance = copy_instance(tmp_path)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=NOW
    )

    assert code == 0
    data = instance / "data"
    assert any((data / "treffpunkte").rglob("*.json"))
    assert any((data / "aktivitaeten").rglob("*.json"))
    assert any((data / "ressourcen").rglob("*.json"))
    assert any((data / "organisationen").glob("*.json"))
    assert any((data / "aktivitaeten" / "programm").glob("*.json"))
    assert source_by_id(report, "programm")["status"] == "ok"
    assert OK_ADAPTERS <= ok_adapters(report)
    joined = load_entities(instance)
    assert all("last_seen" in e for e in joined)
    assert any(e["last_seen"] for e in joined)


def test_cli_force_run_writes_expected_tree(tmp_path: Path):
    instance = copy_instance(tmp_path)
    proc = subprocess.run(
        [
            "uv",
            "run",
            "--project",
            "core",
            "chreisplus",
            "run",
            "--instance",
            str(instance),
            "--force",
        ],
        cwd=REPO,
        check=False,
        capture_output=True,
        text=True,
    )

    assert proc.returncode == 0, proc.stderr
    data = instance / "data"
    assert any((data / "treffpunkte").rglob("*.json"))
    assert any((data / "aktivitaeten").rglob("*.json"))
    assert any((data / "ressourcen").rglob("*.json"))
    assert any((data / "organisationen").glob("*.json"))
    report = json.loads(
        (instance / "state" / "run-report.json").read_text(encoding="utf-8")
    )
    assert OK_ADAPTERS <= ok_adapters(report)


def test_second_run_empty_data_diff(tmp_path: Path):
    instance = copy_instance(tmp_path)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    data = instance / "data"
    before = {p: p.read_bytes() for p in data.rglob("*.json")}
    assert before
    seen = first_seen_by_path(data)

    _, report = run(instance, fixtures_dir=FIXTURES, force=True, now=LATER)

    after = {p: p.read_bytes() for p in data.rglob("*.json")}
    assert before == after
    assert first_seen_by_path(data) == seen
    for src in report["sources"]:
        assert src["changed"] == 0, src
        assert src["new"] == 0, src


def test_corrupt_ics_event_errors_sibling_written(tmp_path: Path):
    instance = copy_instance(tmp_path)
    fixtures = copy_fixtures(tmp_path)
    ics = fixtures / "kalender.ics"
    ics.write_text(
        ics.read_text(encoding="utf-8").replace("SUMMARY:Offenes Ping-Pong\n", ""),
        encoding="utf-8",
    )

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "kalender")
    assert src is not None
    assert src["errors"]
    assert any("ping-pong-1" in str(e) for e in src["errors"])
    written = list((instance / "data" / "aktivitaeten" / "kalender").glob("*.json"))
    assert written
    texts = [p.read_text(encoding="utf-8") for p in written]
    assert any("Offener Workshop" in t for t in texts)
    assert all("Offenes Ping-Pong" not in t for t in texts)


def test_manuell_bearbeitet_file_unchanged_when_fixture_changes(tmp_path: Path):
    instance = copy_instance(tmp_path)
    fixtures = copy_fixtures(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    path = (
        instance / "data" / "treffpunkte" / "orte" / "tp_spielplatz-test-6aa8090a.json"
    )
    assert path.is_file()
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc["manuell_bearbeitet"] = True
    path.write_text(dumps(doc), encoding="utf-8")
    before = path.read_bytes()

    payload = json.loads((fixtures / "treffpunkte.json").read_text(encoding="utf-8"))
    payload[0]["title"] = "Geändert"
    (fixtures / "treffpunkte.json").write_text(
        json.dumps(payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    run(instance, fixtures_dir=fixtures, force=True, now=LATER)

    assert path.read_bytes() == before


def test_missing_rest_payload_keeps_existing_files_and_alerts(tmp_path: Path):
    instance = copy_instance(tmp_path)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    before = tree_bytes(instance / "data")
    assert before

    quellen = instance / "quellen"
    quellen.mkdir(exist_ok=True)
    for path in quellen.glob("*.yml"):
        path.unlink()
    (quellen / "crawl.yml").write_text(BROKEN_REST_YML, encoding="utf-8")

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=LATER)

    src = source_by_id(report, "crawl-src")
    assert src is not None
    assert src["status"] == "failed"
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert"
        for a in report["alerts"]
    )
    assert tree_bytes(instance / "data") == before
    assert code == 1


def test_orte_nullpunkt_maps_structured_zusatzangaben(tmp_path: Path):
    instance = copy_instance(tmp_path)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    path = instance / "data" / "treffpunkte" / "orte" / "tp_nullpunkt-d989c64a.json"
    doc = json.loads(path.read_text(encoding="utf-8"))

    assert doc["slug"] == "nullpunkt-d989c64a"
    assert doc["kontakt"] == {
        "website": "https://beispiel.test/nullpunkt-info",
        "email": "nullpunkt@beispiel.test",
        "telefonnummern": ["+41 44 000 00 01", "Tel. nur werktags 9–12"],
    }
    assert doc["oeffnungszeiten"] == [
        {
            "bezeichnung": {"de": "Gebäude"},
            "wochentage": {"dienstag": "09:00–17:00"},
        }
    ]
    assert doc["merkmale"] == [
        {
            "bezeichnung": {"de": "Hindernisfreiheit"},
            "gruppe": "zugaenglichkeit",
            "werte": ["Code 3 (https://beispiel.test/barrierefreiheit)"],
        },
        {
            "bezeichnung": {"de": "ÖV-Anbindung"},
            "gruppe": "hinweis",
            "werte": ["www.beispiel.test/oev"],
        },
    ]


def test_inside_point_gets_quartier_outside_still_written(tmp_path: Path):
    instance = copy_instance(tmp_path)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    docs = [
        json.loads(p.read_text(encoding="utf-8"))
        for p in (instance / "data" / "treffpunkte" / "orte").glob("*.json")
    ]
    assert any(
        d.get("quartier") == "Testquartier" and d.get("kreis") == 1 for d in docs
    )
    outside = [d for d in docs if d.get("ausserhalb_perimeter") is True]
    assert outside
    for doc in outside:
        assert (
            instance / "data" / "treffpunkte" / "orte" / f"{doc['id']}.json"
        ).is_file()


def test_dry_run_reports_removed_without_writing(tmp_path: Path):
    instance = copy_instance(tmp_path)
    fixtures = copy_fixtures(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    before_state = tree_bytes(instance / "state")
    assert before_data
    assert before_state

    payload = json.loads((fixtures / "treffpunkte.json").read_text(encoding="utf-8"))
    assert len(payload) >= 2
    (fixtures / "treffpunkte.json").write_text(
        json.dumps(payload[:1], indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    code, report = run(
        instance, fixtures_dir=fixtures, force=True, dry_run=True, now=LATER
    )

    assert code == 0
    assert report["removed"]
    src = source_by_id(report, "orte")
    assert src is not None
    assert src["removed"] >= 1
    assert tree_bytes(instance / "data") == before_data
    assert tree_bytes(instance / "state") == before_state


def test_empty_rest_payload_zero_records_alert_no_delete(tmp_path: Path):
    instance = copy_instance(tmp_path)
    fixtures = copy_fixtures(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert before

    (fixtures / "treffpunkte.json").write_text("[]\n", encoding="utf-8")
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=LATER)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src is not None
    assert src["status"] == "ok"
    assert src["removed"] == 0
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "alert"
        for a in report["alerts"]
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert after == before


def test_load_entities_joins_last_seen_not_on_disk(tmp_path: Path):
    instance = copy_instance(tmp_path)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    joined = load_entities(instance)
    assert joined
    assert all(e.get("last_seen") for e in joined)
    for path in (instance / "data").rglob("*.json"):
        on_disk = json.loads(path.read_text(encoding="utf-8"))
        assert "last_seen" not in on_disk


FOLDER_TO_ENTITAET = {
    "treffpunkte": "treffpunkt",
    "aktivitaeten": "aktivitaet",
    "ressourcen": "ressource",
    "organisationen": "organisation",
}


def test_contract_after_force_run_every_json_and_quelle_validates(tmp_path: Path):
    instance = copy_instance(tmp_path)
    code, _report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    allowed = load_kategorien(instance)
    data = instance / "data"
    written = list(data.rglob("*.json"))
    assert written
    for path in written:
        folder = path.relative_to(data).parts[0]
        entitaet = FOLDER_TO_ENTITAET[folder]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, entitaet, allowed) == [], path

    for quelle_path in sorted((instance / "quellen").glob("*.yml")):
        raw = yaml.safe_load(quelle_path.read_text(encoding="utf-8"))
        assert validate_quelle(raw) == [], quelle_path
