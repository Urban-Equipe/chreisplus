import json
import shutil
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import pytest

from chreisplus.cli import main
from chreisplus.hervorhebungen import SyncResult as HighlightSync
from chreisplus.saison import SaisonSyncResult

CORE = Path(__file__).resolve().parents[1]
BEISPIEL = CORE / "beispiel-stadt"

ORTE_YML = """\
id: orte
name: Test Orte
organisation:
  name: Test Org
  website: https://example.org
adapter: rest
url: file:treffpunkte.json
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


def seed_instance(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    (path / "quellen").mkdir(exist_ok=True)
    shutil.copy(BEISPIEL / "kategorien.yml", path / "kategorien.yml")
    shutil.copytree(BEISPIEL / "geo", path / "geo", dirs_exist_ok=True)
    return path


def write_quelle(instance: Path, name: str, content: str) -> None:
    (instance / "quellen" / name).write_text(content, encoding="utf-8")


def tree_bytes(root: Path) -> dict[str, bytes]:
    if not root.exists():
        return {}
    return {
        str(p.relative_to(root)): p.read_bytes()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def test_cli_force_run_creates_files(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    with pytest.raises(SystemExit) as exc:
        main(["run", "--instance", str(instance), "--force"])

    assert exc.value.code == 0
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))
    assert (instance / "state" / "run-report.json").is_file()


def test_cli_dry_run_prints_json_and_writes_nothing(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    with pytest.raises(SystemExit) as exc:
        main(["run", "--instance", str(instance), "--force", "--dry-run"])

    assert exc.value.code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["sources"]
    assert payload["sources"][0]["id"] == "orte"
    assert not (instance / "data").exists()
    assert not (instance / "state" / "run-report.json").exists()
    if (instance / "state").exists():
        leftovers = [
            p.relative_to(instance / "state")
            for p in (instance / "state").rglob("*")
            if p.is_file()
        ]
        assert all(p.parts[0] == "cache" for p in leftovers)


def test_cli_dry_run_after_run_preserves_bytes(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    with pytest.raises(SystemExit):
        main(["run", "--instance", str(instance), "--force"])
    capsys.readouterr()
    before_data = tree_bytes(instance / "data")
    before_state = {
        rel: data
        for rel, data in tree_bytes(instance / "state").items()
        if not rel.startswith("cache/")
    }

    with pytest.raises(SystemExit) as exc:
        main(["run", "--instance", str(instance), "--force", "--dry-run"])

    assert exc.value.code == 0
    json.loads(capsys.readouterr().out)
    assert tree_bytes(instance / "data") == before_data
    after_state = {
        rel: data
        for rel, data in tree_bytes(instance / "state").items()
        if not rel.startswith("cache/")
    }
    assert after_state == before_state


def test_cli_all_due_failed_exit_1(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "crawl.yml", BROKEN_REST_YML)

    with pytest.raises(SystemExit) as exc:
        main(["run", "--instance", str(instance), "--force"])

    assert exc.value.code == 1


def test_cli_requires_instance():
    with pytest.raises(SystemExit) as exc:
        main(["run"])
    assert exc.value.code == 2


def test_cli_quellen_aktiv_writes_snapshot_without_token(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 0
    payload = json.loads(
        (instance / "state" / "quellen_aktiv.json").read_text(encoding="utf-8")
    )
    assert payload["quellen"]["orte"] is True


def test_cli_quellen_aktiv_syncs_highlights(monkeypatch, tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    seen = {}

    def fake_highlights(instance_dir, **kwargs):
        seen["instance"] = instance_dir
        seen["kwargs"] = kwargs
        return HighlightSync(ok=True)

    monkeypatch.setattr("chreisplus.cli.sync_hervorhebungen", fake_highlights)
    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 0
    assert seen["instance"] == instance
    assert isinstance(seen["kwargs"]["now"], datetime)
    assert seen["kwargs"]["now"].tzinfo is not None


def test_cli_quellen_aktiv_exits_1_when_highlights_fail(monkeypatch, tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    snapshot = instance / "state" / "hervorhebungen.json"
    snapshot.parent.mkdir(parents=True)
    kept = '{"eintraege":["bleibt"]}\n'
    snapshot.write_text(kept, encoding="utf-8")

    def fake_highlights(instance_dir, **kwargs):
        return HighlightSync(ok=False, error="down")

    monkeypatch.setattr("chreisplus.cli.sync_hervorhebungen", fake_highlights)
    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 1
    assert snapshot.read_text(encoding="utf-8") == kept


def test_cli_quellen_aktiv_highlight_failure_writes_error_to_stderr(
    monkeypatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    def fake_highlights(instance_dir, **kwargs):
        return HighlightSync(ok=False, error="highlight sync failed")

    monkeypatch.setattr("chreisplus.cli.sync_hervorhebungen", fake_highlights)
    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 1
    assert capsys.readouterr().err == "highlight sync failed\n"


def test_cli_quellen_aktiv_skips_highlights_when_sources_fail(
    monkeypatch, tmp_path: Path
):
    instance = seed_instance(tmp_path / "inst")
    called = {"n": 0}

    def fake_sources(instance_dir, **kwargs):
        return SimpleNamespace(ok=False, error="down")

    def fake_highlights(instance_dir, **kwargs):
        called["n"] += 1
        return HighlightSync(ok=True)

    monkeypatch.setattr("chreisplus.cli.sync_quellen_aktiv", fake_sources)
    monkeypatch.setattr("chreisplus.cli.sync_hervorhebungen", fake_highlights)
    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 1
    assert called["n"] == 0


def test_cli_saison_without_token_exits_0(tmp_path: Path):
    instance = tmp_path / "inst"
    instance.mkdir()
    (instance / "theme.yml").write_text("active_season: herbst\n", encoding="utf-8")

    with pytest.raises(SystemExit) as exc:
        main(["saison", "--instance", str(instance)])

    assert exc.value.code == 0
    assert not (instance / "state" / "saison.json").exists()


def test_cli_saison_failure_writes_error_to_stderr(
    monkeypatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
):
    monkeypatch.setattr(
        "chreisplus.cli.sync_saison",
        lambda _instance: SaisonSyncResult(ok=False, error="saison sync failed"),
    )

    with pytest.raises(SystemExit) as exc:
        main(["saison", "--instance", str(tmp_path)])

    assert exc.value.code == 1
    assert capsys.readouterr().err == "saison sync failed\n"


def test_run_enables_live_geocode(monkeypatch, tmp_path: Path):
    seen = {}

    def fake_run(instance_dir, **kwargs):
        seen.update(kwargs)
        return 0, {"sources": []}

    monkeypatch.setattr("chreisplus.cli.run", fake_run)
    with pytest.raises(SystemExit) as exc:
        main(["run", "--instance", str(tmp_path)])
    assert exc.value.code == 0
    assert seen.get("live_geocode") is True
