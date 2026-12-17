import json
import os
import shutil
import time
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

import pytest

from chreisplus.adapters.result import AdapterBatch
from chreisplus.geo.geocode import GeoLookup
from chreisplus.geo.geocode_cache import CachedGeocoder
from chreisplus.hervorhebungen import SyncResult as HighlightSync
from chreisplus.quellen_aktiv import SyncResult
from chreisplus.runner import _note_geocode, run
from chreisplus.store.canonical import load_entities, load_last_seen
from chreisplus.store.serialize import dumps, write_json

CORE = Path(__file__).resolve().parents[1]
BEISPIEL = CORE / "beispiel-stadt"
FIXTURES = CORE / "fixtures"
NOW = datetime(2026, 8, 28, 12, 0, tzinfo=timezone(timedelta(hours=2)))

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

CRAWL_GEO_YML = """\
id: orte
name: Test Orte
organisation:
  name: Test Org
  website: https://example.org
adapter: crawl
url: file:primary.html
frequenz: taeglich
entitaet: treffpunkt
external_id: url
item_selector: article.place
selectors:
  title: h2
  url: ::attr(data-link)
  address: .address
mapping:
  titel: title
  adresse: address
  lat: lat
  lon: lon
defaults:
  kategorien:
    - meet
enrichments:
  - url: file:map.html
    item_selector: .marker
    selectors:
      url: ::attr(data-link)
      lat: ::attr(data-lat)
      lon: ::attr(data-lon)
    join:
      primary: url
      enrichment: url
    fields: [lat, lon]
    required: true
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
lizenz: cc0
bildrechte: keine
aktiv: true
"""

CRAWL_GEO_OPTIONAL_YML = CRAWL_GEO_YML.replace(
    "geo:\n  required: true",
    "geo:\n  required: false",
)

INACTIVE_YML = """\
id: ruhend
name: Ruhend
organisation:
  name: Ruhend Org
adapter: rest
url: file:treffpunkte.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: false
"""


def seed_instance(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    (path / "quellen").mkdir(exist_ok=True)
    shutil.copy(BEISPIEL / "kategorien.yml", path / "kategorien.yml")
    shutil.copytree(BEISPIEL / "geo", path / "geo", dirs_exist_ok=True)
    return path


def write_quelle(instance: Path, name: str, content: str) -> None:
    (instance / "quellen" / name).write_text(content, encoding="utf-8")


def write_places(path: Path, count: int, *, title: str | None = "Place") -> None:
    rows = []
    for i in range(count):
        row = {
            "id": f"p{i}",
            "address": "Teststrasse 1, 8000 Zürich",
            "lat": 47.38,
            "lon": 8.54,
        }
        if title is not None:
            row["title"] = f"{title} {i}"
        rows.append(row)
    path.write_text(json.dumps(rows) + "\n", encoding="utf-8")


def tree_bytes(root: Path) -> dict[str, bytes]:
    if not root.exists():
        return {}
    return {
        str(p.relative_to(root)): p.read_bytes()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def source_by_id(report: dict, source_id: str) -> dict:
    return next(s for s in report["sources"] if s["id"] == source_id)


def write_geo_pages(fixtures: Path, map_rows: str) -> None:
    fixtures.mkdir(exist_ok=True)
    (fixtures / "primary.html").write_text(
        (
            "<article class='place' data-link='https://example.org/gz-a/'>"
            "<h2>GZ A</h2><span class='address'>A-Strasse 1</span></article>"
            "<article class='place' data-link='https://example.org/gz-b/'>"
            "<h2>GZ B</h2><span class='address'>B-Strasse 2</span></article>"
        ),
        encoding="utf-8",
    )
    (fixtures / "map.html").write_text(map_rows, encoding="utf-8")


def geo_marker(slug: str = "gz-a", *, lat: str = "47.40", lon: str = "8.50") -> str:
    return (
        f"<div class='marker' data-link='https://example.org/{slug}/' "
        f"data-lat='{lat}' data-lon='{lon}'></div>"
    )


def run_state_bytes(instance: Path) -> dict[str, bytes]:
    state = instance / "state"
    return {
        name: (state / name).read_bytes()
        for name in ("source_runs.json", "last_seen.json")
    }


def divergent_identity_geo_yml() -> str:
    return CRAWL_GEO_YML.replace(
        "external_id: url",
        "external_id: identity",
    ).replace(
        "  url: ::attr(data-link)\n",
        "  url: ::attr(data-link)\n  identity: ::attr(data-identity)\n",
        1,
    )


def document_path(instance: Path, external_id: str) -> Path:
    for path in (instance / "data" / "treffpunkte").rglob("*.json"):
        document = json.loads(path.read_text(encoding="utf-8"))
        if document["external_id"] == external_id:
            return path
    raise AssertionError(f"document not found: {external_id}")


def read_document(instance: Path, external_id: str) -> dict:
    return json.loads(document_path(instance, external_id).read_text(encoding="utf-8"))


def test_force_run_creates_files(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["new"] >= 1
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))
    assert (instance / "data" / "organisationen" / "orte.json").is_file()
    org = json.loads(
        (instance / "data" / "organisationen" / "orte.json").read_text(encoding="utf-8")
    )
    assert org["id"] == "og_orte"
    assert org["slug"] == "orte"
    assert org["external_id"] == "orte:orte"
    runs = json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    )
    assert runs["orte"] == NOW.isoformat()
    last_seen = load_last_seen(instance)
    assert any(k.startswith("orte:") for k in last_seen)
    joined = load_entities(instance)
    assert joined
    assert all(e.get("last_seen") for e in joined)
    assert (instance / "state" / "run-report.json").is_file()


def test_dry_run_does_not_change_bytes(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    before_data = tree_bytes(instance / "data")
    before_state = tree_bytes(instance / "state")
    assert before_data
    assert before_state

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert tree_bytes(instance / "data") == before_data
    assert tree_bytes(instance / "state") == before_state


def test_dry_run_on_empty_instance_writes_nothing(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert source_by_id(report, "orte")["new"] >= 1
    assert not (instance / "data").exists()
    assert not (instance / "state").exists()


def test_missing_rest_payload_source_failed_with_alert(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "crawl.yml", BROKEN_REST_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "crawl-src")
    assert src["status"] == "failed"
    assert src["health"] == "fail"
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert not (
        instance / "state" / "source_runs.json"
    ).exists() or "crawl-src" not in json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    )
    assert (
        not list((instance / "data").rglob("*.json"))
        if (instance / "data").exists()
        else True
    )


def test_empty_payload_after_prior_data_zero_records_alert_no_delete(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    payload.write_bytes((FIXTURES / "treffpunkte.json").read_bytes())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    runs_after_first = json.loads(
        (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
    )
    before = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert before

    payload.write_text("[]\n", encoding="utf-8")
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["removed"] == 0
    assert src["health"] == "fail"
    assert src["item_count"] == 0
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert (
        json.loads(
            (instance / "state" / "source_runs.json").read_text(encoding="utf-8")
        )
        == runs_after_first
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert after == before


def test_entity_type_change_drops_the_previous_folder(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    assert list((instance / "data" / "treffpunkte" / "orte").glob("*.json"))

    ressource_yml = (
        ORTE_YML.replace("entitaet: treffpunkt", "entitaet: ressource")
        .replace("  adresse: address\n", "")
        .replace(
            "defaults:\n  kategorien:\n    - meet\n",
            "defaults:\n"
            "  ressourcenart: unterstuetzung\n"
            "  zugang: auf_anfrage\n"
            "  kategorien: []\n",
        )
    )
    write_quelle(instance, "orte.yml", ressource_yml)
    code, report = run(
        instance,
        fixtures_dir=FIXTURES,
        force=True,
        now=NOW + timedelta(days=1),
    )

    assert code == 0, report
    assert source_by_id(report, "orte")["removed"] >= 1
    assert not (instance / "data" / "treffpunkte" / "orte").exists()
    docs = list((instance / "data" / "ressourcen" / "orte").glob("*.json"))
    assert docs
    for path in docs:
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert doc["id"].startswith("rs_")
        assert doc["ressourcenart"] == "unterstuetzung"


def test_all_blank_ids_after_prior_data_does_not_delete(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    payload.write_bytes((FIXTURES / "treffpunkte.json").read_bytes())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert before

    payload.write_text('[{"id": "", "title": "No Id"}]\n', encoding="utf-8")
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["removed"] == 0
    assert any(e.get("message") == "missing external id" for e in src["errors"])
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "alert" for a in src["alerts"]
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert after == before


def test_zero_records_first_run_is_warn(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text("[]\n", encoding="utf-8")
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["health"] == "warn"
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "warn" for a in src["alerts"]
    )
    assert (instance / "state" / "source_runs.json").is_file()


def test_item_count_drop_fail_keeps_files_and_skips_source_runs(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 8)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    runs_before = (instance / "state" / "source_runs.json").read_bytes()
    before = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert len(before) == 8

    write_places(payload, 3)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "fail"
    assert src["item_count"] == 3
    assert src["previous_item_count"] == 8
    assert src["removed"] == 0
    assert any(
        a["kind"] == "item_count_drop" and a["severity"] == "alert"
        for a in src["alerts"]
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert len(after) == 8
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before


def test_item_count_drop_fail_keeps_media_stock(tmp_path: Path):
    features = [(f"p{i}", f"Platz {i}") for i in range(8)]
    images = {f"p{i}/image1.jpg": JPEG for i in range(8)}
    fixtures, instance = seed_places(tmp_path, features, images)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_images = {path.name: path.read_bytes() for path in image_files(instance)}
    assert len(before_images) == 8
    unobserved_names = {
        only_image_of(instance, f"places:p{i}").name for i in range(2, 8)
    }

    write_places_geojson(
        fixtures,
        [("p0", "Platz 0"), ("p1", "Platz 1"), ("pnew", "Platz neu")],
    )
    write_images_zip(
        fixtures,
        {
            "p0/image1.jpg": JPEG_ALT,
            "p1/image1.jpg": JPEG_ALT,
            "pnew/image1.jpg": JPEG_ALT,
        },
    )
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "places")
    assert src["health"] == "fail"
    assert src["item_count"] == 3
    assert src["previous_item_count"] == 8
    assert src["removed"] == 0
    preserved = [a for a in src["alerts"] if a["kind"] == "media_preserved"]
    assert len(preserved) == 1
    assert preserved[0]["severity"] == "warn"
    after_images = {path.name: path.read_bytes() for path in image_files(instance)}
    assert len(after_images) == 8
    for name in unobserved_names:
        assert name in after_images
        assert after_images[name] == before_images[name]
    for path in (instance / "data" / "treffpunkte" / "places").glob("*.json"):
        document = json.loads(path.read_text(encoding="utf-8"))
        for image in document.get("bilder") or []:
            assert image_path(instance, image["bild_url"]).is_file()
    assert "bilder" not in read_document(instance, "places:pnew")


def test_item_count_drop_warn_still_deletes(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 10)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    runs_before = (instance / "state" / "source_runs.json").read_bytes()
    write_places(payload, 6)
    later = NOW + timedelta(hours=1)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=later)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "warn"
    assert src["removed"] == 4
    assert any(
        a["kind"] == "item_count_drop" and a["severity"] == "warn"
        for a in src["alerts"]
    )
    runs_after = (instance / "state" / "source_runs.json").read_bytes()
    assert runs_after != runs_before
    assert json.loads(runs_after)["orte"] == later.isoformat()


def test_required_fields_collapse_is_fail(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 10)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    write_places(payload, 5)
    missing = json.loads(payload.read_text(encoding="utf-8"))
    for row in json.loads(
        json.dumps(
            [
                {
                    "id": f"p{i}",
                    "address": "Teststrasse 1, 8000 Zürich",
                    "lat": 47.38,
                    "lon": 8.54,
                }
                for i in range(5, 10)
            ]
        )
    ):
        missing.append(row)
    payload.write_text(json.dumps(missing) + "\n", encoding="utf-8")

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    src = source_by_id(report, "orte")
    assert src["health"] == "fail"
    assert src["item_count"] == 10
    assert any(a["kind"] == "required_fields_missing" for a in src["alerts"])


def test_item_count_drop_error_message_beats_transform_error(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    write_places(payload, 8)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    rows = json.loads(payload.read_text(encoding="utf-8"))[:3]
    del rows[0]["title"]
    payload.write_text(json.dumps(rows) + "\n", encoding="utf-8")

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    src = source_by_id(report, "orte")
    assert code == 0
    assert src["health"] == "fail"
    assert any(e.get("external_id") == "orte:p0" for e in src["errors"])
    assert "item_count_drop" in (src.get("error_message") or "")
    assert src["errors"][0]["message"] not in (src.get("error_message") or "")


def test_item_count_drop_keeps_unobserved_follow_fingerprints(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    articles = []
    for i in range(8):
        articles.append(
            "<article class='grid-item neu' "
            f"data-link='file:detail{i}.html'><h2>Yoga {i}</h2></article>"
        )
        (fixtures / f"detail{i}.html").write_text(
            "<div class='partial'><p>gratis</p></div>",
            encoding="utf-8",
        )
    (fixtures / "listing.html").write_text("".join(articles), encoding="utf-8")
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "prog.yml", FOLLOW_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    fp_path = instance / "state" / "follow_fingerprints.json"
    before = json.loads(fp_path.read_text(encoding="utf-8"))
    assert len(before["prog"]) == 8

    (fixtures / "listing.html").write_text("".join(articles[:3]), encoding="utf-8")
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    src = source_by_id(report, "prog")
    assert code == 0
    assert src["health"] == "fail"
    assert src["removed"] == 0
    after = json.loads(fp_path.read_text(encoding="utf-8"))
    assert after["prog"].keys() == before["prog"].keys()


def test_inactive_skipped(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "ruhend.yml", INACTIVE_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "ruhend")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "inactive"
    assert (
        not list((instance / "data").rglob("*.json"))
        if (instance / "data").exists()
        else True
    )


def test_inactive_from_overlay_skipped_with_force(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=True, aktiv={"orte": False}),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "inactive"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )


def test_pocketbase_unavailable_skips_all_and_exits_1(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=False, aktiv={}, error="down"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "pocketbase unavailable"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )


def test_highlight_sync_failure_skips_harvest(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=True, aktiv={"orte": True}),
    )
    monkeypatch.setattr(
        "chreisplus.runner.sync_hervorhebungen",
        lambda *args, **kwargs: HighlightSync(ok=False, error="down"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "pocketbase unavailable"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )


def test_dry_run_does_not_write_quellen_aktiv_snapshot(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert not (instance / "state" / "quellen_aktiv.json").is_file()


def test_not_due_skipped_without_force(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    write_json(instance / "state" / "source_runs.json", {"orte": NOW.isoformat()})

    code, report = run(instance, fixtures_dir=FIXTURES, force=False, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "not due"


def test_invalid_yaml_fails_and_other_sources_continue(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "aaa.yml", "not: [valid\n")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    bad = source_by_id(report, "aaa")
    assert bad["status"] == "failed"
    assert bad["health"] == "fail"
    assert source_by_id(report, "orte")["status"] == "ok"
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))


def test_partial_failure_exit_0(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "crawl.yml", BROKEN_REST_YML)
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    assert source_by_id(report, "crawl-src")["status"] == "failed"
    assert source_by_id(report, "orte")["status"] == "ok"


def test_adapter_error_leaves_files_and_skips_source_runs(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("file:treffpunkte.json", "file:does-not-exist.json"),
    )
    before = tree_bytes(instance / "data")
    runs_before = (instance / "state" / "source_runs.json").read_bytes()
    last_seen_before = (instance / "state" / "last_seen.json").read_bytes()

    later = NOW + timedelta(hours=1)
    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=later)

    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert tree_bytes(instance / "data") == before
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before
    assert (instance / "state" / "last_seen.json").read_bytes() == last_seen_before
    assert code == 1


def test_adapter_timeout_uses_source_seconds(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    before = tree_bytes(instance / "data")
    runs_before = (instance / "state" / "source_runs.json").read_bytes()

    def hang(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.4)
        return AdapterBatch(records=[])

    monkeypatch.setattr("chreisplus.runner.fetch_batch", hang)
    timed = ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.05\naktiv: true")
    write_quelle(instance, "orte.yml", timed)

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, now=NOW + timedelta(hours=1)
    )

    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert any("timed out after 0.05s" in e["message"] for e in src["errors"])
    assert tree_bytes(instance / "data") == before
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before
    assert not (instance / "state" / "follow_fingerprints.json").exists()
    assert code == 1


def test_adapter_timeout_override_allows_slow_fetch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance = seed_instance(tmp_path / "inst")

    def slow(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.05)
        from chreisplus.adapters.registry import fetch_batch as real

        return real(source, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.runner.fetch_batch", slow)
    monkeypatch.setattr("chreisplus.runner.ADAPTER_TIMEOUT_S", 0.01)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 2\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"


def test_adapter_timeout_is_idle_time_not_total_time(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    from chreisplus.adapters import http as http_mod
    from chreisplus.adapters.registry import fetch_batch as real

    instance = seed_instance(tmp_path / "inst")

    def steady(source, fixtures_dir, http=None, **kwargs):
        # six responses 0.05 s apart: 0.3 s in all, never 0.15 s without data
        for _ in range(6):
            time.sleep(0.05)
            http_mod._beat()
        return real(source, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.runner.fetch_batch", steady)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.15\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"


def test_retry_wait_does_not_trip_a_short_idle_limit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    from chreisplus.adapters import http as http_mod
    from chreisplus.adapters.registry import fetch_batch as real

    instance = seed_instance(tmp_path / "inst")

    def retrying(source, fixtures_dir, http=None, **kwargs):
        http_mod._wait(http_mod.HttpConfig(sleep=time.sleep), 0.25)
        return real(source, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.runner.fetch_batch", retrying)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.1\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"


def test_adapter_cap_stops_a_fetch_that_never_goes_quiet(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    from chreisplus.adapters import http as http_mod

    instance = seed_instance(tmp_path / "inst")

    def endless(source, fixtures_dir, http=None, **kwargs):
        for _ in range(40):
            time.sleep(0.02)
            http_mod._beat()
        return AdapterBatch(records=[])

    monkeypatch.setattr("chreisplus.runner.fetch_batch", endless)
    monkeypatch.setattr("chreisplus.runner.ADAPTER_CAP_S", 0.2)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.1\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert any("exceeded the 0.2s cap" in e["message"] for e in src["errors"])
    assert code == 1


def test_adapter_timeout_stops_the_abandoned_worker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    import threading

    from chreisplus.adapters import http as http_mod

    instance = seed_instance(tmp_path / "inst")
    stopped = threading.Event()

    def stalls_then_requests(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.2)
        try:
            http_mod._check_cancelled()
        except http_mod.FetchCancelled:
            stopped.set()
            raise
        return AdapterBatch(records=[])

    monkeypatch.setattr("chreisplus.runner.fetch_batch", stalls_then_requests)
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("aktiv: true", "adapter_timeout_s: 0.05\naktiv: true"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert source_by_id(report, "orte")["status"] == "failed"
    assert stopped.wait(2.0)
    assert code == 1


FOLLOW_YML = """\
id: prog
name: Prog
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:listing.html
frequenz: taeglich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: h2
  url: ::attr(data-link)
  flags: ::attr(class)
mapping:
  titel: title
  weblokalisierung: url
  beschreibung:
    path: detail
    transform: html_text
defaults:
  kategorien: [meet]
  start: "2026-08-28T10:00:00+02:00"
follow:
  url: url
  selectors:
    detail: ".partial::html"
  required: false
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def _follow_instance(
    tmp_path: Path, *, article_class: str = "neu"
) -> tuple[Path, Path]:
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "listing.html").write_text(
        f"<article class='grid-item {article_class}' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "prog.yml", FOLLOW_YML)
    return instance, fixtures


def _follow_images_yml() -> str:
    return (
        FOLLOW_YML.replace(
            '    detail: ".partial::html"\n',
            '    detail: ".partial::html"\n    image: "img.lozad::attr(data-src)"\n',
        )
        .replace(
            "    transform: html_text\n",
            "    transform: html_text\n  bilder:\n    path: _media.bilder\n",
        )
        .replace(
            "bildrechte: keine\naktiv: true\n",
            """\
bildrechte: urheberrecht-vorbehalten
aktiv: true
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
""",
        )
    )


def _follow_images_instance(tmp_path: Path) -> tuple[Path, Path]:
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "listing.html").write_text(
        "<article class='grid-item neu' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<img class='lozad' data-src='file:hero.jpg'>"
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "prog.yml", _follow_images_yml())
    return instance, fixtures


def _prog_yoga(instance: Path) -> dict:
    return json.loads(
        next((instance / "data" / "aktivitaeten" / "prog").glob("*.json")).read_text(
            encoding="utf-8"
        )
    )


def test_follow_second_run_skips_detail_and_keeps_beschreibung(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)

    code1, _ = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code1 == 0
    yoga = _prog_yoga(instance)
    assert "gratis" in yoga["beschreibung"]["de"]
    state = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert state["prog"][yoga["external_id"]]["followed"] is True
    (fixtures / "detail.html").unlink()
    code2, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code2 == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    later = _prog_yoga(instance)
    assert later["beschreibung"] == yoga["beschreibung"]


def test_follow_refetch_reads_unchanged_detail_again(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    write_quelle(
        instance,
        "prog.yml",
        FOLLOW_YML.replace("  required: ", "  refetch: true\n  required: ", 1),
    )

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert "gratis" in _prog_yoga(instance)["beschreibung"]["de"]
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>neue Daten</p></div>", encoding="utf-8"
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )

    assert code == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    assert "neue Daten" in _prog_yoga(instance)["beschreibung"]["de"]


def test_follow_without_selectors_hash_refetches_once(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    path = instance / "state" / "follow_fingerprints.json"
    state = json.loads(path.read_text(encoding="utf-8"))
    row = state["prog"][yoga["external_id"]]
    row.pop("selectors_hash", None)
    path.write_text(json.dumps(state), encoding="utf-8")
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>after-hash</p></div>",
        encoding="utf-8",
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    later = _prog_yoga(instance)
    assert "after-hash" in later["beschreibung"]["de"]
    saved = json.loads(path.read_text(encoding="utf-8"))
    assert "selectors_hash" in saved["prog"][later["external_id"]]


def test_follow_second_run_writes_selectors_hash(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    state = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert isinstance(state["prog"][yoga["external_id"]]["selectors_hash"], str)
    assert len(state["prog"][yoga["external_id"]]["selectors_hash"]) == 64


def test_follow_class_change_refetches(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    (fixtures / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>abgesagt-text</p></div>",
        encoding="utf-8",
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    later = _prog_yoga(instance)
    assert "abgesagt-text" in later["beschreibung"]["de"]


def test_invalid_follow_fingerprints_fail_before_fetch(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    (instance / "state" / "follow_fingerprints.json").write_text("{", encoding="utf-8")
    before = tree_bytes(instance / "data")
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    src = source_by_id(report, "prog")
    assert src["status"] == "failed"
    assert any("fingerprint" in e["message"] for e in src["errors"])
    assert tree_bytes(instance / "data") == before
    assert code == 1


def test_empty_listing_keeps_follow_fingerprints_and_entities(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    code1, _ = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code1 == 0
    yoga = _prog_yoga(instance)
    fp_path = instance / "state" / "follow_fingerprints.json"
    fingerprints = fp_path.read_bytes()
    entity_path = next((instance / "data" / "aktivitaeten" / "prog").glob("*.json"))
    entity_before = entity_path.read_bytes()
    (fixtures / "listing.html").write_text("", encoding="utf-8")
    code2, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code2 == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    assert fp_path.read_bytes() == fingerprints
    assert json.loads(fingerprints)["prog"][yoga["external_id"]]["followed"] is True
    assert entity_path.is_file()
    assert entity_path.read_bytes() == entity_before


def test_follow_string_mapping_skip_keeps_beschreibung(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    write_quelle(
        instance,
        "prog.yml",
        FOLLOW_YML.replace(
            "  beschreibung:\n    path: detail\n    transform: html_text\n",
            "  beschreibung: detail\n",
        ),
    )
    code1, _ = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code1 == 0
    yoga = _prog_yoga(instance)
    assert "gratis" in yoga["beschreibung"]["de"]
    (fixtures / "detail.html").unlink()
    code2, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code2 == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    later = _prog_yoga(instance)
    assert later["beschreibung"] == yoga["beschreibung"]


def test_adapter_timeout_leaves_follow_fingerprints_byte_identical(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    fp_path = instance / "state" / "follow_fingerprints.json"
    before = fp_path.read_bytes()

    def hang(source, fixtures_dir, http=None, **kwargs):
        time.sleep(0.4)
        return AdapterBatch(records=[])

    monkeypatch.setattr("chreisplus.runner.fetch_batch", hang)
    write_quelle(
        instance,
        "prog.yml",
        FOLLOW_YML.replace("aktiv: true", "adapter_timeout_s: 0.05\naktiv: true"),
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    src = source_by_id(report, "prog")
    assert src["status"] == "failed"
    assert any("timed out after 0.05s" in e["message"] for e in src["errors"])
    assert fp_path.read_bytes() == before
    assert code == 1


def test_dry_run_does_not_write_follow_fingerprints(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    fp_path = instance / "state" / "follow_fingerprints.json"
    code1, _ = run(instance, fixtures_dir=fixtures, force=True, dry_run=True, now=NOW)
    assert code1 == 0
    assert not fp_path.exists()
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = fp_path.read_bytes()
    (fixtures / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    code2, _ = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        dry_run=True,
        now=NOW + timedelta(hours=1),
    )
    assert code2 == 0
    assert fp_path.read_bytes() == before


def test_missing_entity_file_refetches_follow_beschreibung(tmp_path: Path):
    instance, fixtures = _follow_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    state = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert state["prog"][yoga["external_id"]]["followed"] is True
    next((instance / "data" / "aktivitaeten" / "prog").glob("*.json")).unlink()
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>wieder-da</p></div>",
        encoding="utf-8",
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    later = _prog_yoga(instance)
    assert "wieder-da" in later["beschreibung"]["de"]


FOLLOW_JPEG = b"\xff\xd8\xff\xe0" + b"follow-jpeg"


def test_http_images_successful_follow_without_image_clears_bilder(tmp_path: Path):
    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(FOLLOW_JPEG)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    yoga = _prog_yoga(instance)
    assert yoga["bilder"][0]["bild_herkunft"] == "quelle"

    (fixtures / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    later = _prog_yoga(instance)
    assert "bilder" not in later


def test_http_images_second_run_skips_follow_and_image_get(tmp_path: Path, monkeypatch):
    from chreisplus.adapters.files import get_payload as real_get

    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(FOLLOW_JPEG)
    calls: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        calls.append(url)
        return real_get(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", wrapped)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert any(
        str(call).endswith("hero.jpg") or "hero.jpg" in str(call) for call in calls
    )
    yoga = _prog_yoga(instance)
    assert yoga["bilder"][0]["bild_herkunft"] == "quelle"
    image_calls = [c for c in calls if "hero.jpg" in str(c)]
    assert image_calls
    calls.clear()
    (fixtures / "detail.html").unlink()
    (fixtures / "hero.jpg").unlink()
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))
    later = _prog_yoga(instance)
    assert later["bilder"] == yoga["bilder"]
    assert later["beschreibung"] == yoga["beschreibung"]
    assert calls == []


def test_http_images_does_not_use_zip_archive_timeout(tmp_path: Path, monkeypatch):
    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(FOLLOW_JPEG)
    monkeypatch.setattr("chreisplus.runner.MEDIA_TIMEOUT_S", 0.0001)
    # If dispatch wrongly wraps each image in the ZIP archive timeout executor
    # with 0.0001s, the source fails or media_failed. It must succeed.
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    assert source_by_id(report, "prog")["status"] == "ok"
    assert "bilder" in _prog_yoga(instance)


def test_http_images_publish_failure_does_not_skip_next_follow(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    from chreisplus.media.zip_images import PreparedMedia

    instance, fixtures = _follow_images_instance(tmp_path)
    (fixtures / "hero.jpg").write_bytes(FOLLOW_JPEG)
    monkeypatch.setattr(
        PreparedMedia,
        "commit",
        lambda self: (_ for _ in ()).throw(OSError("disk full")),
    )
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    entry = source_by_id(report, "prog")
    assert entry["status"] == "ok"
    assert any(a["kind"] == "media_failed" for a in entry["alerts"])
    yoga = _prog_yoga(instance)
    fp_path = instance / "state" / "follow_fingerprints.json"
    if fp_path.exists():
        state = json.loads(fp_path.read_text(encoding="utf-8"))
        assert yoga["external_id"] not in state.get("prog", {})

    monkeypatch.undo()
    (fixtures / "detail.html").write_text(
        "<img class='lozad' data-src='file:hero.jpg'>"
        "<div class='partial'><p>spaeter</p></div>",
        encoding="utf-8",
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code == 0
    later = _prog_yoga(instance)
    assert "spaeter" in later["beschreibung"]["de"]
    assert later["bilder"][0]["bild_herkunft"] == "quelle"


def test_geo_source_reports_resolution_counts_and_detailed_alerts(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["geo"] == {"resolved": 1, "unresolved": 1}
    assert src["alerts"] == [
        {
            "kind": "geo_missing",
            "severity": "warn",
            "external_id": "orte:https://example.org/gz-b/",
            "fields": ["lat", "lon"],
            "message": "source coordinates are missing",
        }
    ]
    missing = read_document(instance, "orte:https://example.org/gz-b/")
    assert missing["lat"] is None
    assert missing["lon"] is None


def test_geo_source_preserves_ambiguous_enrichment_as_only_record_alert(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    marker = geo_marker()
    write_geo_pages(fixtures, marker + marker + geo_marker("gz-b"))
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["alerts"] == [
        {
            "kind": "enrichment_ambiguous",
            "severity": "warn",
            "external_id": "orte:https://example.org/gz-a/",
            "fields": ["lat", "lon"],
            "message": "multiple enrichment rows matched the primary record",
        }
    ]


def test_geo_missing_with_distinct_join_key_uses_one_canonical_alert(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    (fixtures / "primary.html").write_text(
        (
            "<article class='place' data-link='https://example.org/gz-a/' "
            "data-identity='entity-a'>"
            "<h2>GZ A</h2><span class='address'>A-Strasse 1</span></article>"
            "<article class='place' data-link='https://example.org/gz-b/' "
            "data-identity='entity-b'>"
            "<h2>GZ B</h2><span class='address'>B-Strasse 2</span></article>"
        ),
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", divergent_identity_geo_yml())

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["alerts"] == [
        {
            "kind": "geo_missing",
            "severity": "warn",
            "external_id": "orte:entity-b",
            "fields": ["lat", "lon"],
            "message": "source coordinates are missing",
        }
    ]


def test_ambiguous_geo_with_distinct_join_key_suppresses_generic_missing(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    marker = geo_marker()
    write_geo_pages(fixtures, marker + marker + geo_marker("gz-b"))
    (fixtures / "primary.html").write_text(
        (
            "<article class='place' data-link='https://example.org/gz-a/' "
            "data-identity='entity-a'>"
            "<h2>GZ A</h2><span class='address'>A-Strasse 1</span></article>"
            "<article class='place' data-link='https://example.org/gz-b/' "
            "data-identity='entity-b'>"
            "<h2>GZ B</h2><span class='address'>B-Strasse 2</span></article>"
        ),
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", divergent_identity_geo_yml())

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["alerts"] == [
        {
            "kind": "enrichment_ambiguous",
            "severity": "warn",
            "external_id": "orte:entity-a",
            "fields": ["lat", "lon"],
            "message": "multiple enrichment rows matched the primary record",
        }
    ]


def test_non_geo_enrichment_missing_stays_visible_with_canonical_id(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker("gz-c"))
    (fixtures / "primary.html").write_text(
        (
            "<article class='place' data-link='https://example.org/gz-a/'>"
            "<h2>GZ A</h2><span class='address'>A-Strasse 1</span></article>"
        ),
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    source_yml = CRAWL_GEO_YML.replace(
        """\
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
""",
        "",
    ).replace("    required: true", "    required: false")
    write_quelle(instance, "orte.yml", source_yml)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["alerts"] == [
        {
            "kind": "enrichment_missing",
            "severity": "warn",
            "external_id": "orte:https://example.org/gz-a/",
            "fields": ["lat", "lon"],
            "message": "no enrichment row matched the primary record",
        }
    ]


def test_required_geo_enrichment_failure_preserves_data_and_run_state(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    runs_before = (instance / "state" / "source_runs.json").read_bytes()
    last_seen_before = (instance / "state" / "last_seen.json").read_bytes()
    (fixtures / "map.html").write_text("<div class='other'></div>", encoding="utf-8")

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert tree_bytes(instance / "data") == before_data
    assert (instance / "state" / "source_runs.json").read_bytes() == runs_before
    assert (instance / "state" / "last_seen.json").read_bytes() == last_seen_before


def test_required_enrichment_without_join_keys_preserves_data_and_run_state(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    before_state = run_state_bytes(instance)
    (fixtures / "map.html").write_text(
        "<div class='marker' data-lat='47.40' data-lon='8.50'></div>",
        encoding="utf-8",
    )

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert src["errors"] == [
        {"message": "required enrichment extracted zero usable join keys"}
    ]
    assert tree_bytes(instance / "data") == before_data
    assert run_state_bytes(instance) == before_state


def test_required_enrichment_without_primary_match_preserves_data_and_run_state(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    before_state = run_state_bytes(instance)
    (fixtures / "map.html").write_text(geo_marker("gz-umbenannt"), encoding="utf-8")

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert src["errors"] == [
        {"message": "required enrichment matched zero primary records"}
    ]
    assert tree_bytes(instance / "data") == before_data
    assert run_state_bytes(instance) == before_state


def test_required_geo_without_any_resolution_fails_before_writes(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker() + geo_marker("gz-b"))
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    before_state = run_state_bytes(instance)
    write_geo_pages(
        fixtures,
        geo_marker(lat="10.00") + geo_marker("gz-b", lat="10.00"),
    )

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "failed"
    assert src["geo"] == {"resolved": 0, "unresolved": 2}
    assert src["errors"] == [
        {"message": "geo required: source resolved no usable coordinates"}
    ]
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert tree_bytes(instance / "data") == before_data
    assert run_state_bytes(instance) == before_state


def test_required_geo_partial_resolution_writes_records_and_counts(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker() + geo_marker("gz-b", lat="10.00"))
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["geo"] == {"resolved": 1, "unresolved": 1}
    assert src["new"] == 2
    assert [item["kind"] for item in src["alerts"]] == ["geo_implausible"]
    assert read_document(instance, "orte:https://example.org/gz-a/")["lat"] == 47.40
    assert read_document(instance, "orte:https://example.org/gz-b/")["lat"] is None


def test_drop_outside_bounds_skips_implausible_record(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker() + geo_marker("gz-b", lat="10.00"))
    instance = seed_instance(tmp_path / "inst")
    write_quelle(
        instance,
        "orte.yml",
        CRAWL_GEO_YML.replace(
            "geo:\n  required: true",
            "geo:\n  required: true\n  drop_outside: true",
        ),
    )

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["geo"] == {"resolved": 1, "unresolved": 0}
    assert src["new"] == 1
    assert read_document(instance, "orte:https://example.org/gz-a/")["lat"] == 47.40
    with pytest.raises(AssertionError, match="document not found"):
        document_path(instance, "orte:https://example.org/gz-b/")


def test_exclude_ids_drops_record_and_removes_stored_file(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker() + geo_marker("gz-b"))
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    document_path(instance, "orte:https://example.org/gz-b/")

    write_quelle(
        instance,
        "orte.yml",
        CRAWL_GEO_YML + "exclude_ids:\n  - https://example.org/gz-b/\n",
    )
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(days=1)
    )

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["removed"] == 1
    read_document(instance, "orte:https://example.org/gz-a/")
    with pytest.raises(AssertionError, match="document not found"):
        document_path(instance, "orte:https://example.org/gz-b/")


def test_optional_geo_writes_fully_unresolved_batch(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(
        fixtures,
        geo_marker(lat="10.00") + geo_marker("gz-b", lat="10.00"),
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_OPTIONAL_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert src["geo"] == {"resolved": 0, "unresolved": 2}
    assert src["new"] == 2
    assert read_document(instance, "orte:https://example.org/gz-a/")["lat"] is None
    assert read_document(instance, "orte:https://example.org/gz-b/")["lat"] is None


def test_geo_dry_run_matches_real_report_without_writes(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_geo_pages(fixtures, geo_marker())
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", CRAWL_GEO_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_data = tree_bytes(instance / "data")
    before_state = tree_bytes(instance / "state")
    later = NOW + timedelta(hours=1)

    dry_code, dry_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        dry_run=True,
        now=later,
    )

    assert tree_bytes(instance / "data") == before_data
    assert tree_bytes(instance / "state") == before_state
    real_code, real_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=later,
    )
    dry_src = source_by_id(dry_report, "orte")
    real_src = source_by_id(real_report, "orte")
    assert dry_code == real_code == 0
    assert dry_src["geo"] == real_src["geo"] == {"resolved": 1, "unresolved": 1}
    assert [item["kind"] for item in dry_src["alerts"]] == [
        item["kind"] for item in real_src["alerts"]
    ]


ORG_YML = """\
id: verein
name: Quartierverein
organisation:
  name: Quartierverein
adapter: rest
url: file:organisation.json
frequenz: taeglich
entitaet: organisation
external_id: id
mapping:
  name: name
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_organisation_source_not_self_deleted(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "organisation.json").write_text(
        '[{"id": "verein-1", "name": "Quartierverein"}]\n',
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "verein.yml", ORG_YML)

    code1, report1 = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code1 == 0
    src1 = source_by_id(report1, "verein")
    assert src1["status"] == "ok"
    org_path = instance / "data" / "organisationen" / "verein.json"
    assert org_path.is_file()
    first = json.loads(org_path.read_text(encoding="utf-8"))
    assert first["name"] == "Quartierverein"
    assert first["external_id"] == "verein:verein-1"
    first_seen = first["first_seen"]
    assert first_seen == NOW.isoformat()

    later = NOW + timedelta(hours=1)
    code2, report2 = run(instance, fixtures_dir=fixtures, force=True, now=later)

    assert code2 == 0
    src2 = source_by_id(report2, "verein")
    assert src2["status"] == "ok"
    assert org_path.is_file()
    second = json.loads(org_path.read_text(encoding="utf-8"))
    assert second["name"] == "Quartierverein"
    assert second["external_id"] == "verein:verein-1"
    assert second["first_seen"] == first_seen


def test_organisation_source_two_records_fails_and_writes_nothing(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "organisation.json").write_text(
        '[{"id": "a", "name": "A"}, {"id": "b", "name": "B"}]\n',
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "verein.yml", ORG_YML)
    org_path = instance / "data" / "organisationen" / "verein.json"

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    src = source_by_id(report, "verein")
    assert src["status"] == "failed"
    assert any(
        a["kind"] == "source_failed" and a["severity"] == "alert" for a in src["alerts"]
    )
    assert not org_path.exists()
    assert not (instance / "state" / "source_runs.json").exists()
    assert code == 1


FEED_YML = """\
id: feed
name: Test Feed
organisation:
  name: Feed Org
adapter: rss
url: file:no-guid.rss
frequenz: taeglich
entitaet: aktivitaet
external_id: id
mapping:
  titel: title
  start: published
  weblokalisierung: link
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_rss_items_without_guid_are_errors_not_one_entity(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "no-guid.rss").write_text(
        """\
<?xml version="1.0"?>
<rss version="2.0"><channel><title>t</title>
<item><title>First</title><link>https://example.org/a</link><pubDate>Wed, 12 Aug 2026 16:00:00 GMT</pubDate></item>
<item><title>Second</title><link>https://example.org/b</link><pubDate>Wed, 12 Aug 2026 17:00:00 GMT</pubDate></item>
<item><guid>kept-1</guid><title>Kept</title><link>https://example.org/c</link><pubDate>Wed, 12 Aug 2026 18:00:00 GMT</pubDate></item>
</channel></rss>
""",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "feed.yml", FEED_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "feed")
    assert src["status"] == "ok"
    missing = [e for e in src["errors"] if e.get("external_id") is None]
    assert len(missing) == 2
    files = list((instance / "data" / "aktivitaeten" / "feed").glob("*.json"))
    assert len(files) == 1
    written = json.loads(files[0].read_text(encoding="utf-8"))
    assert written["external_id"] == "feed:kept-1"
    assert written["titel"] == {"de": "Kept"}


def test_http_yml_user_agent_is_used(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    instance = seed_instance(tmp_path / "inst")
    (instance / "http.yml").write_text("user_agent: ua-from-yml\n", encoding="utf-8")
    write_quelle(
        instance,
        "orte.yml",
        ORTE_YML.replace("file:treffpunkte.json", "https://example.org/t.json"),
    )
    seen: dict[str, str] = {}

    def fake_get(url: str, http=None):
        seen["ua"] = http.user_agent if http else ""
        return (FIXTURES / "treffpunkte.json").read_bytes()

    monkeypatch.setattr("chreisplus.adapters.http.get", fake_get)
    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert seen["ua"] == "ua-from-yml"


JPEG = b"\xff\xd8\xff\xe0" + b"runner-jpeg"
JPEG_ALT = b"\xff\xd8\xff\xe0" + b"runner-jpeg-neu"
PLACES_PUBLIC_URL = "https://data.example.org/dataset/places"

PLACES_YML = """\
id: places
name: Test Places
organisation:
  name: City
  website: https://example.org
adapter: geojson
url: file:places.geojson
public_url: https://data.example.org/dataset/places
frequenz: taeglich
entitaet: treffpunkt
external_id: properties.poi_id
mapping:
  titel: properties.name
  adresse: properties.adresse
  lat: _geojson.lat
  lon: _geojson.lon
  bilder:
    path: _media.bilder
media:
  type: zip_images
  url: file:images.zip
  record_key: properties.poi_id
  path_regex: "^(?P<key>[^/]+)/.+$"
  limit: 1
  bild_herkunft: open_data
  source_url: https://data.example.org/images.zip
  limits:
    max_archive_bytes: 100000
    max_entries: 50
    max_file_bytes: 10000
    max_total_uncompressed_bytes: 50000
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: cc0
aktiv: true
"""


def place_feature(poi_id: str, name: str | None) -> dict:
    """A name of ``None`` omits the mapped title and fails record validation."""
    properties = {"poi_id": poi_id, "adresse": "Platzweg 1"}
    if name is not None:
        properties["name"] = name
    return {
        "type": "Feature",
        "id": poi_id,
        "geometry": {"type": "Point", "coordinates": [8.50, 47.40]},
        "properties": properties,
    }


def write_places_geojson(
    fixtures: Path, features: list[tuple[str, str | None]]
) -> None:
    fixtures.mkdir(exist_ok=True)
    payload = {
        "type": "FeatureCollection",
        "features": [place_feature(poi_id, name) for poi_id, name in features],
    }
    (fixtures / "places.geojson").write_text(json.dumps(payload), encoding="utf-8")


def write_images_zip(fixtures: Path, entries: dict[str, bytes]) -> None:
    fixtures.mkdir(exist_ok=True)
    out = BytesIO()
    with ZipFile(out, "w", compression=ZIP_STORED) as archive:
        for name, body in entries.items():
            archive.writestr(name, body)
    (fixtures / "images.zip").write_bytes(out.getvalue())


def break_media_url(instance: Path) -> None:
    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace("url: file:images.zip", "url: file:fehlt.zip"),
    )


def image_files(instance: Path) -> list[Path]:
    folder = instance / "data" / "bilder" / "places"
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.iterdir() if p.is_file())


def image_path(instance: Path, bild_url: str) -> Path:
    assert bild_url.startswith("/bilder/places/")
    return instance / "data" / "bilder" / "places" / bild_url.rsplit("/", 1)[1]


def only_image_of(instance: Path, external_id: str) -> Path:
    bilder = read_document(instance, external_id)["bilder"]
    assert len(bilder) == 1
    return image_path(instance, bilder[0]["bild_url"])


def mark_manual(instance: Path, external_id: str) -> Path:
    path = document_path(instance, external_id)
    document = json.loads(path.read_text(encoding="utf-8"))
    document["manuell_bearbeitet"] = True
    path.write_text(dumps(document), encoding="utf-8")
    return path


def seed_places(tmp_path: Path, features: list[tuple[str, str]], images: dict) -> tuple:
    fixtures = tmp_path / "fixtures"
    write_places_geojson(fixtures, features)
    write_images_zip(fixtures, images)
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "places.yml", PLACES_YML)
    return fixtures, instance


def test_media_run_publishes_images_and_reports_counts(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["media"] == {
        "status": "updated",
        "matched": 1,
        "selected": 1,
        "missing": 1,
        "orphaned": 0,
        "invalid": 0,
    }
    doc = read_document(instance, "places:p1")
    assert doc["bilder"][0]["bild_url"].startswith("/bilder/places/")
    assert doc["bilder"][0]["bild_quelle_url"] == "https://data.example.org/images.zip"
    assert doc["bilder"][0]["bild_herkunft"] == "open_data"
    assert "bilder" not in read_document(instance, "places:p2")
    assert len(list((instance / "data" / "bilder" / "places").glob("*.jpg"))) == 1


def test_public_url_is_the_canonical_source_link(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert read_document(instance, "places:p1")["source_url"] == PLACES_PUBLIC_URL
    org = json.loads(
        (instance / "data" / "organisationen" / "places.json").read_text(
            encoding="utf-8"
        )
    )
    assert org["source_url"] == PLACES_PUBLIC_URL


def test_media_dry_run_plans_counts_without_writing_bytes(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        dry_run=True,
        now=NOW,
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["media"] == {
        "status": "updated",
        "matched": 1,
        "selected": 1,
        "missing": 1,
        "orphaned": 0,
        "invalid": 0,
    }
    assert not (instance / "data").exists()
    assert not (instance / "state").exists()


def test_media_failure_preserves_images_and_continues_import(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    existing_image = image_files(instance)[0]
    old_image_bytes = existing_image.read_bytes()

    write_places_geojson(fixtures, [("p1", "Updated title"), ("p2", "Platz B")])
    break_media_url(instance)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["media"]["status"] == "preserved"
    assert entry["media"]["selected"] == 0
    assert any(a["kind"] == "media_failed" for a in entry["alerts"])
    updated = read_document(instance, "places:p1")
    assert updated["titel"]["de"] == "Updated title"
    assert updated["bilder"] == old_bilder
    assert existing_image.read_bytes() == old_image_bytes


def test_media_failure_imports_new_record_without_bilder(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]

    write_places_geojson(fixtures, [("p1", "Platz A"), ("p2", "Platz B")])
    break_media_url(instance)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["new"] == 1
    assert entry["media"]["status"] == "preserved"
    assert "bilder" not in read_document(instance, "places:p2")
    assert read_document(instance, "places:p1")["bilder"] == old_bilder
    assert len(image_files(instance)) == 1


def test_media_failure_drops_images_of_removed_records(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    kept = read_document(instance, "places:p1")["bilder"][0]["bild_url"]
    assert len(image_files(instance)) == 2

    write_places_geojson(fixtures, [("p1", "Platz A")])
    break_media_url(instance)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["removed"] == 1
    assert entry["media"]["status"] == "preserved"
    assert read_document(instance, "places:p1")["bilder"][0]["bild_url"] == kept
    assert [f"/bilder/places/{p.name}" for p in image_files(instance)] == [kept]


def test_media_failure_leaves_no_staging_or_backup_artifacts(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    break_media_url(instance)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1))

    assert [p.name for p in sorted((instance / "data" / "bilder").iterdir())] == [
        "places"
    ]


def test_source_without_media_reports_no_media_section(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    _, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert "media" not in source_by_id(report, "orte")


def test_zero_records_keep_media_stock_while_deletion_is_suppressed(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = tree_bytes(instance / "data")
    assert before

    write_places_geojson(fixtures, [])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["removed"] == 0
    assert entry["media"] == {
        "status": "preserved",
        "matched": 0,
        "selected": 0,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    preserved = [a for a in entry["alerts"] if a["kind"] == "media_preserved"]
    assert len(preserved) == 1
    assert preserved[0]["severity"] == "warn"
    assert preserved[0]["message"] == (
        "zero records: kept the existing image stock because "
        "entity deletion is suppressed"
    )
    assert any(a["kind"] == "zero_records" for a in entry["alerts"])
    assert tree_bytes(instance / "data") == before


STATIC_PLACES_YML = """\
id: places
name: Test Places
organisation:
  name: City
  website: https://example.org
adapter: geojson
url: file:places.geojson
public_url: https://data.example.org/dataset/places
frequenz: taeglich
entitaet: treffpunkt
external_id: properties.poi_id
mapping:
  titel: properties.name
  adresse: properties.adresse
  lat: _geojson.lat
  lon: _geojson.lon
  bilder:
    path: _media.bilder
media:
  type: static_image
  file: logo.png
  bild_herkunft: erlaubnis
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""

PNG_LOGO = b"\x89PNG\r\n\x1a\n" + b"shared-logo"


def test_static_image_is_published_once_for_every_record(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_places_geojson(
        fixtures, [("p1", "NBH Eins"), ("p2", "Verein Nachbarschaftshilfe")]
    )
    instance = seed_instance(tmp_path / "inst")
    (instance / "quellen" / "logo.png").write_bytes(PNG_LOGO)
    write_quelle(instance, "places.yml", STATIC_PLACES_YML)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    entry = source_by_id(report, "places")
    assert entry["media"] == {
        "status": "updated",
        "matched": 2,
        "selected": 2,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    published = instance / "data" / "bilder" / "places" / "logo.png"
    assert published.read_bytes() == PNG_LOGO
    for external_id, titel in (
        ("places:p1", "NBH Eins"),
        ("places:p2", "Verein Nachbarschaftshilfe"),
    ):
        doc = read_document(instance, external_id)
        assert doc["titel"]["de"] == titel
        assert doc["bilder"] == [
            {
                "bild_url": "/bilder/places/logo.png",
                "bild_herkunft": "erlaubnis",
                "bild_urheber": "City",
                "bild_lizenz": "urheberrecht-vorbehalten",
            }
        ]
    before = tree_bytes(instance / "data")
    second, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )
    assert second == 0, second_report
    assert tree_bytes(instance / "data") == before


def test_static_image_replacement_publishes_when_one_record_is_manual(
    tmp_path: Path,
):
    fixtures = tmp_path / "fixtures"
    write_places_geojson(fixtures, [("p1", "NBH Eins"), ("p2", "NBH Zwei")])
    instance = seed_instance(tmp_path / "inst")
    logo = instance / "quellen" / "logo.png"
    logo.write_bytes(PNG_LOGO)
    write_quelle(instance, "places.yml", STATIC_PLACES_YML)
    published = instance / "data" / "bilder" / "places" / "logo.png"
    assert not published.exists()

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    assert published.read_bytes() == PNG_LOGO
    mark_manual(instance, "places:p1")
    replacement = b"\x89PNG\r\n\x1a\n" + b"replacement-logo"
    logo.write_bytes(replacement)

    second, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert second == 0, second_report
    entry = source_by_id(second_report, "places")
    assert entry["media"]["status"] == "updated"
    assert published.read_bytes() == replacement


def test_static_image_empty_delivery_keeps_the_published_logo(tmp_path: Path):
    fixtures = tmp_path / "fixtures"
    write_places_geojson(fixtures, [("p1", "Platz A")])
    instance = seed_instance(tmp_path / "inst")
    (instance / "quellen" / "logo.png").write_bytes(PNG_LOGO)
    write_quelle(instance, "places.yml", STATIC_PLACES_YML)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before = tree_bytes(instance / "data")

    write_places_geojson(fixtures, [])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0, report
    entry = source_by_id(report, "places")
    assert entry["removed"] == 0
    assert entry["media"] == {
        "status": "preserved",
        "matched": 0,
        "selected": 0,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    assert tree_bytes(instance / "data") == before


def test_manual_entity_keeps_image_bytes_when_archive_replaces_the_path(
    tmp_path: Path,
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    manual = mark_manual(instance, "places:p1")
    manual_bytes = manual.read_bytes()
    protected = only_image_of(instance, "places:p1")
    assert protected.read_bytes() == JPEG

    write_images_zip(fixtures, {"p1/image1.jpg": JPEG_ALT, "p2/image1.jpg": JPEG_ALT})
    write_places_geojson(fixtures, [("p1", "Neuer Titel"), ("p2", "Platz B")])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["media"]["status"] == "updated"
    assert manual.read_bytes() == manual_bytes
    assert only_image_of(instance, "places:p1") == protected
    assert protected.read_bytes() == JPEG
    assert only_image_of(instance, "places:p2").read_bytes() == JPEG_ALT


def test_manual_entity_keeps_image_bytes_when_archive_omits_the_path(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    manual = mark_manual(instance, "places:p1")
    manual_bytes = manual.read_bytes()
    protected = only_image_of(instance, "places:p1")

    write_images_zip(fixtures, {"p2/image1.jpg": JPEG})
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["media"]["status"] == "updated"
    assert manual.read_bytes() == manual_bytes
    assert only_image_of(instance, "places:p1") == protected
    assert protected.read_bytes() == JPEG


def test_manual_image_protection_tolerates_a_missing_image_folder(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    manual = mark_manual(instance, "places:p1")
    manual_bytes = manual.read_bytes()
    shutil.rmtree(instance / "data" / "bilder" / "places")

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["media"]["status"] == "updated"
    assert manual.read_bytes() == manual_bytes
    assert only_image_of(instance, "places:p2").read_bytes() == JPEG


def test_media_fetch_timeout_preserves_images(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    protected = only_image_of(instance, "places:p1")

    def hanging_get_payload(url: str, fixtures_dir: Path, http=None) -> bytes:
        time.sleep(0.5)
        return b""

    monkeypatch.setattr("chreisplus.runner.MEDIA_TIMEOUT_S", 0.05)
    monkeypatch.setattr("chreisplus.runner.get_payload", hanging_get_payload)
    write_places_geojson(fixtures, [("p1", "Neuer Titel")])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["media"]["status"] == "preserved"
    failed = [a for a in entry["alerts"] if a["kind"] == "media_failed"]
    assert len(failed) == 1
    assert "timed out" in failed[0]["message"]
    updated = read_document(instance, "places:p1")
    assert updated["titel"]["de"] == "Neuer Titel"
    assert updated["bilder"] == old_bilder
    assert protected.read_bytes() == JPEG


def test_invalid_preserved_bilder_fail_record_validation(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    path = document_path(instance, "places:p1")
    document = json.loads(path.read_text(encoding="utf-8"))
    document["bilder"] = [
        {"bild_url": "/bilder/places/x.jpg", "bild_herkunft": "unbekannt"}
    ]
    path.write_text(dumps(document), encoding="utf-8")
    before = path.read_bytes()

    write_places_geojson(fixtures, [("p1", "Neuer Titel")])
    break_media_url(instance)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 0
    assert entry["media"]["status"] == "preserved"
    assert any(
        error.get("external_id") == "places:p1"
        and any("unbekannt" in field for field in error["fields"])
        for error in entry["errors"]
    )
    assert path.read_bytes() == before


@pytest.mark.parametrize(
    "second_archive",
    [
        pytest.param({"p2/image1.jpg": JPEG_ALT}, id="archive-omits-image"),
        pytest.param(
            {"p1/image1.jpg": JPEG_ALT, "p2/image1.jpg": JPEG_ALT},
            id="archive-changes-image",
        ),
    ],
)
def test_transform_error_keeps_the_image_of_the_untouched_document(
    tmp_path: Path, second_archive: dict
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    kept = document_path(instance, "places:p1")
    kept_bytes = kept.read_bytes()
    protected = only_image_of(instance, "places:p1")

    write_places_geojson(fixtures, [("p1", None), ("p2", "Platz B")])
    write_images_zip(fixtures, second_archive)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["media"]["status"] == "updated"
    assert any(error.get("external_id") == "places:p1" for error in entry["errors"])
    assert kept.read_bytes() == kept_bytes
    assert only_image_of(instance, "places:p1") == protected
    assert protected.read_bytes() == JPEG
    assert only_image_of(instance, "places:p2").read_bytes() == JPEG_ALT


def test_media_commit_failure_keeps_import_and_old_images(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    protected = only_image_of(instance, "places:p1")

    write_places_geojson(fixtures, [("p1", "Neuer Titel"), ("p2", "Platz B")])
    write_images_zip(fixtures, {"p1/image1.jpg": JPEG_ALT, "p2/image1.jpg": JPEG_ALT})

    def half_finished_commit(prepared) -> None:
        """Move the old stock aside, then fail before the new one lands."""
        backup = prepared.target_dir.with_name(f".{prepared.target_dir.name}.backup")
        os.replace(prepared.target_dir, backup)
        raise OSError("cross-device link")

    monkeypatch.setattr(
        "chreisplus.media.zip_images.commit_prepared_media", half_finished_commit
    )
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["new"] == 1
    assert entry["media"]["status"] == "preserved"
    failed = [a for a in entry["alerts"] if a["kind"] == "media_failed"]
    assert len(failed) == 1
    assert "media publish failed" in failed[0]["message"]
    updated = read_document(instance, "places:p1")
    assert updated["titel"]["de"] == "Neuer Titel"
    assert updated["bilder"] == old_bilder
    assert protected.read_bytes() == JPEG
    assert "bilder" not in read_document(instance, "places:p2")
    assert [p.name for p in sorted((instance / "data" / "bilder").iterdir())] == [
        "places"
    ]


def test_media_protect_copy_failure_keeps_import_and_old_images(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    manual = mark_manual(instance, "places:p1")
    manual_bytes = manual.read_bytes()
    manual_image = only_image_of(instance, "places:p1")
    old_bilder = read_document(instance, "places:p2")["bilder"]
    other_image = only_image_of(instance, "places:p2")

    write_places_geojson(
        fixtures,
        [("p1", "Platz A"), ("p2", "Neuer Titel"), ("p3", "Platz C")],
    )
    write_images_zip(
        fixtures,
        {
            "p1/image1.jpg": JPEG_ALT,
            "p2/image1.jpg": JPEG_ALT,
            "p3/image1.jpg": JPEG_ALT,
        },
    )

    def failing_copyfile(src, dst, **kwargs):
        raise OSError("no space left on device")

    monkeypatch.setattr(shutil, "copyfile", failing_copyfile)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["new"] == 1
    assert entry["media"]["status"] == "preserved"
    failed = [a for a in entry["alerts"] if a["kind"] == "media_failed"]
    assert len(failed) == 1
    assert "media publish failed" in failed[0]["message"]
    assert manual.read_bytes() == manual_bytes
    assert manual_image.read_bytes() == JPEG
    updated = read_document(instance, "places:p2")
    assert updated["titel"]["de"] == "Neuer Titel"
    assert updated["bilder"] == old_bilder
    assert other_image.read_bytes() == JPEG
    assert "bilder" not in read_document(instance, "places:p3")
    assert [p.name for p in sorted((instance / "data" / "bilder").iterdir())] == [
        "places"
    ]


def test_media_prune_failure_keeps_import_and_old_images(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    protected = only_image_of(instance, "places:p1")
    real_unlink = Path.unlink

    def failing_image_unlink(self: Path, *args, **kwargs):
        if self.suffix == ".jpg":
            raise OSError("read-only file system")
        return real_unlink(self, *args, **kwargs)

    write_places_geojson(fixtures, [("p1", "Neuer Titel")])
    break_media_url(instance)
    monkeypatch.setattr(Path, "unlink", failing_image_unlink)
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["removed"] == 1
    assert entry["media"]["status"] == "preserved"
    assert any(
        a["kind"] == "media_failed" and "media publish failed" in a["message"]
        for a in entry["alerts"]
    )
    updated = read_document(instance, "places:p1")
    assert updated["titel"]["de"] == "Neuer Titel"
    assert updated["bilder"] == old_bilder
    assert protected.read_bytes() == JPEG


def test_media_source_failure_reports_no_media_change(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    (fixtures / "places.geojson").write_text("{}\n", encoding="utf-8")

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 1
    entry = source_by_id(report, "places")
    assert entry["status"] == "failed"
    assert entry["media"] == {
        "status": "none",
        "matched": 0,
        "selected": 0,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    assert image_files(instance) == []


def image_tree_bytes(instance: Path) -> dict[str, bytes]:
    root = instance / "data" / "bilder"
    return tree_bytes(root) if root.exists() else {}


def _assert_zero_selection_preservation(
    instance: Path,
    report: dict,
    *,
    missing: int,
    old_bilder: list,
    before_image_bytes: dict[str, bytes],
    updated_title: str,
) -> None:
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["changed"] == 1
    assert entry["media"]["status"] == "preserved"
    assert entry["media"]["selected"] == 0
    assert entry["media"]["missing"] == missing
    preserved = [a for a in entry["alerts"] if a["kind"] == "media_preserved"]
    assert len(preserved) == 1
    assert preserved[0]["severity"] == "alert"
    assert "zero images selected" in preserved[0]["message"]
    updated = read_document(instance, "places:p1")
    assert updated["titel"]["de"] == updated_title
    assert updated["bilder"] == old_bilder
    assert image_tree_bytes(instance) == before_image_bytes
    assert [p.name for p in sorted((instance / "data" / "bilder").iterdir())] == [
        "places"
    ]
    assert not list((instance / "data" / "bilder").glob(".places.staging-*"))
    assert not (instance / "data" / "bilder" / ".places.backup").exists()


def test_zero_selection_renamed_record_key_preserves_stock(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    before_image_bytes = image_tree_bytes(instance)

    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace(
            "record_key: properties.poi_id",
            "record_key: properties.missing_id",
        ),
    )
    write_places_geojson(fixtures, [("p1", "Renamed title"), ("p2", "Platz B")])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    _assert_zero_selection_preservation(
        instance,
        report,
        missing=2,
        old_bilder=old_bilder,
        before_image_bytes=before_image_bytes,
        updated_title="Renamed title",
    )


def test_zero_selection_bad_path_regex_preserves_stock(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    old_bilder = read_document(instance, "places:p1")["bilder"]
    before_image_bytes = image_tree_bytes(instance)

    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace(
            'path_regex: "^(?P<key>[^/]+)/.+$"',
            'path_regex: "^archive/(?P<key>[^/]+)/.+$"',
        ),
    )
    write_places_geojson(fixtures, [("p1", "Regex mismatch title"), ("p2", "Platz B")])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    _assert_zero_selection_preservation(
        instance,
        report,
        missing=2,
        old_bilder=old_bilder,
        before_image_bytes=before_image_bytes,
        updated_title="Regex mismatch title",
    )


def test_geo_required_discard_reports_media_none_with_zero_counters(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace(
            "defaults:",
            """geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
defaults:""",
        ),
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    before_images = image_tree_bytes(instance)

    write_places_geojson(fixtures, [("p1", "Platz A")])
    (fixtures / "places.geojson").write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "poi_id": "p1",
                            "name": "Platz A",
                            "adresse": "Platzweg 1",
                        },
                        "geometry": None,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 1
    entry = source_by_id(report, "places")
    assert entry["status"] == "failed"
    assert entry["media"] == {
        "status": "none",
        "matched": 0,
        "selected": 0,
        "missing": 0,
        "orphaned": 0,
        "invalid": 0,
    }
    assert image_tree_bytes(instance) == before_images


def test_numeric_record_key_selects_images_in_runner(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("42", "Numeric ID")],
        {"42/image1.jpg": JPEG},
    )
    (fixtures / "places.geojson").write_text(
        json.dumps(
            {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "poi_id": 42,
                            "name": "Numeric ID",
                            "adresse": "Platzweg 1",
                        },
                        "geometry": {
                            "type": "Point",
                            "coordinates": [8.50, 47.40],
                        },
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["media"]["selected"] == 1
    assert read_document(instance, "places:42")["bilder"][0]["bild_url"].startswith(
        "/bilder/places/"
    )


def test_zero_selection_prunes_removed_entity_images(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A"), ("p2", "Platz B")],
        {"p1/image1.jpg": JPEG, "p2/image1.jpg": JPEG},
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    kept_url = read_document(instance, "places:p1")["bilder"][0]["bild_url"]
    removed_url = read_document(instance, "places:p2")["bilder"][0]["bild_url"]
    assert len(image_files(instance)) == 2

    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace(
            'path_regex: "^(?P<key>[^/]+)/.+$"',
            'path_regex: "^archive/(?P<key>[^/]+)/.+$"',
        ),
    )
    write_places_geojson(fixtures, [("p1", "Platz A")])
    code, report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(hours=1),
    )

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["media"]["status"] == "preserved"
    assert entry["media"]["selected"] == 0
    assert entry["removed"] == 1
    assert read_document(instance, "places:p1")["bilder"][0]["bild_url"] == kept_url
    remaining_ids = {
        json.loads(path.read_text(encoding="utf-8"))["external_id"]
        for path in (instance / "data" / "treffpunkte" / "places").glob("*.json")
    }
    assert remaining_ids == {"places:p1"}
    remaining = [f"/bilder/places/{path.name}" for path in image_files(instance)]
    assert remaining == [kept_url]
    assert removed_url not in remaining


def test_zero_selection_without_existing_stock_does_not_alert(tmp_path: Path):
    fixtures, instance = seed_places(
        tmp_path,
        [("p1", "Platz A")],
        {"p1/image1.jpg": JPEG},
    )
    write_quelle(
        instance,
        "places.yml",
        PLACES_YML.replace(
            'path_regex: "^(?P<key>[^/]+)/.+$"',
            'path_regex: "^archive/(?P<key>[^/]+)/.+$"',
        ),
    )

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0
    entry = source_by_id(report, "places")
    assert entry["status"] == "ok"
    assert entry["new"] == 1
    assert entry["media"]["status"] == "updated"
    assert entry["media"]["selected"] == 0
    assert entry["media"]["missing"] == 1
    assert not any(a["kind"] == "media_preserved" for a in entry["alerts"])
    assert "bilder" not in read_document(instance, "places:p1")
    assert image_files(instance) == []


def test_dry_run_does_not_call_health_logger(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    called = []
    monkeypatch.setattr(
        "chreisplus.runner.log_source_run",
        lambda *args, **kwargs: called.append(1) or [],
    )
    run(instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW)
    assert called == []


def test_health_logger_exception_does_not_change_exit_or_files(
    tmp_path: Path, monkeypatch
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    def boom(*args, **kwargs):
        raise RuntimeError("pb down")

    monkeypatch.setattr("chreisplus.runner.log_source_run", boom)
    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)
    assert code == 0
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))
    src = source_by_id(report, "orte")
    assert any(a["kind"] == "health_log_failed" for a in src["alerts"])


class RecordingGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls: list[str] = []

    def geocode(self, address: str) -> GeoLookup:
        self.calls.append(address)
        return self.lookup


NO_COORD_YML = """\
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
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
"""

ORG_ADRESSE_YML = """\
id: haus
name: Haus Agenda
organisation:
  name: Haus
  website: https://haus.example
  adresse: Langmauerstrasse 7, 8006 Zürich
adapter: rest
url: file:events.json
frequenz: taeglich
entitaet: aktivitaet
external_id: id
mapping:
  titel: title
  start: start
  weblokalisierung: url
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_organisation_adresse_is_geocoded(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "events.json").write_text(
        json.dumps(
            [
                {
                    "id": "e1",
                    "title": "Kurs",
                    "start": "2026-09-01T18:00:00+02:00",
                    "url": "https://haus.example/kurs",
                }
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "haus.yml", ORG_ADRESSE_YML)
    fake = RecordingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )

    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=fake
    )

    assert code == 0
    assert fake.calls == ["Langmauerstrasse 7, 8006 Zürich"]
    src = source_by_id(report, "haus")
    assert src["geocode"]["hit"] == 1
    org = json.loads(
        (instance / "data" / "organisationen" / "haus.json").read_text(encoding="utf-8")
    )
    assert org["adresse"] == "Langmauerstrasse 7, 8006 Zürich"
    assert org["lat"] == 47.38
    assert org["lon"] == 8.54
    assert org["quartier"] == "Testquartier"


def test_dry_run_live_geocode_builds_production_geocoder(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    seen: list[Path] = []

    class FakeGeocoder:
        def geocode(self, address: str) -> GeoLookup:
            raise AssertionError("fixture records already have coordinates")

    def fake_build(instance_dir: Path, http, now):
        seen.append(instance_dir)
        return FakeGeocoder()

    monkeypatch.setattr("chreisplus.runner.build_production_geocoder", fake_build)
    code, _report = run(
        instance,
        fixtures_dir=FIXTURES,
        force=True,
        dry_run=True,
        now=NOW,
        live_geocode=True,
    )
    assert code == 0
    assert seen == [instance]
    assert not (instance / "data").exists()
    assert not (instance / "state" / "run-report.json").exists()


def test_load_existing_failure_does_not_abort_source(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps(
            [
                {
                    "id": "p0",
                    "title": "Place 0",
                    "address": "A",
                    "lat": 47.38,
                    "lon": 8.54,
                },
                {
                    "id": "p1",
                    "title": "Place 1",
                    "address": "B",
                    "lat": 47.38,
                    "lon": 8.54,
                },
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    code, _report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0

    from chreisplus.runner import _load_existing as real_load

    def boom(entity_index: dict[str, Path], external_id: str) -> dict | None:
        if external_id == "orte:p0":
            raise json.JSONDecodeError("Expecting property name", "{not json", 1)
        return real_load(entity_index, external_id)

    monkeypatch.setattr("chreisplus.runner._load_existing", boom)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    src = source_by_id(report, "orte")
    assert src["status"] == "ok"
    assert any(err.get("external_id") == "orte:p0" for err in src["errors"])
    assert read_document(instance, "orte:p1")["titel"]["de"] == "Place 1"


def test_run_without_live_geocode_does_not_call_injected_network(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Teststrasse 1"}])
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    assert code == 0
    src = source_by_id(report, "orte")
    assert "geocode" not in src
    doc = json.loads(
        next((instance / "data" / "treffpunkte" / "orte").glob("*.json")).read_text(
            encoding="utf-8"
        )
    )
    assert doc["lat"] is None


def test_run_reports_geocode_counters(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps(
            [
                {"id": "p0", "title": "Place 0", "address": "Teststrasse 1"},
                {"id": "p1", "title": "Place 1", "address": "Online"},
            ]
        )
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    fake = RecordingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )

    def geocode(address: str) -> GeoLookup:
        fake.calls.append(address)
        if address == "Online":
            return GeoLookup(kind="miss", message="no geocoder result")
        return fake.lookup

    fake.geocode = geocode  # type: ignore[method-assign]
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=fake
    )
    assert code == 0
    src = source_by_id(report, "orte")
    assert src["geocode"] == {
        "hit": 1,
        "miss": 1,
        "ambiguous": 0,
        "implausible": 0,
        "error": 0,
        "cache_hit": 0,
    }
    assert "geocode_miss" in {a["kind"] for a in src["alerts"]}


def test_non_hit_keeps_stored_coordinates(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Teststrasse 1"}])
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    hit = RecordingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=hit)
    miss = RecordingGeocoder(GeoLookup(kind="miss", message="no geocoder result"))
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=miss
    )
    assert code == 0
    doc = json.loads(
        next((instance / "data" / "treffpunkte" / "orte").glob("*.json")).read_text(
            encoding="utf-8"
        )
    )
    assert doc["lat"] == 47.38
    assert doc["lon"] == 8.54
    assert doc["quartier"] == "Testquartier"
    src = source_by_id(report, "orte")
    assert src["geocode"]["miss"] == 1
    assert "geocode_miss" in {a["kind"] for a in src["alerts"]}


def test_non_hit_does_not_keep_coordinates_after_address_change(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    payload = fixtures / "treffpunkte.json"
    payload.write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Teststrasse 1"}])
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    hit = RecordingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=hit)
    payload.write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Online"}]) + "\n",
        encoding="utf-8",
    )
    miss = RecordingGeocoder(GeoLookup(kind="miss", message="no geocoder result"))
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=miss
    )
    assert code == 0
    doc = json.loads(
        next((instance / "data" / "treffpunkte" / "orte").glob("*.json")).read_text(
            encoding="utf-8"
        )
    )
    assert doc["lat"] is None
    assert doc["lon"] is None
    assert doc["quartier"] is None
    src = source_by_id(report, "orte")
    assert src["geocode"]["miss"] == 1


def test_manual_record_is_not_geocoded(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Teststrasse 1"}])
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    fake = RecordingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    run(instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=fake)
    path = next((instance / "data" / "treffpunkte" / "orte").glob("*.json"))
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc["manuell_bearbeitet"] = True
    path.write_text(dumps(doc), encoding="utf-8")
    fake.calls.clear()
    run(instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=fake)
    assert fake.calls == []


class CountingGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls = 0

    def geocode(self, address: str) -> GeoLookup:
        self.calls += 1
        return self.lookup


def test_run_cache_hit_skips_inner_geocoder(tmp_path: Path):
    fixtures = tmp_path / "fx"
    fixtures.mkdir()
    (fixtures / "treffpunkte.json").write_text(
        json.dumps([{"id": "p0", "title": "Place 0", "address": "Teststrasse 1"}])
        + "\n",
        encoding="utf-8",
    )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", NO_COORD_YML)
    inner = CountingGeocoder(
        GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address")
    )
    cache = CachedGeocoder(inner, instance / "state" / "cache" / "geocode", NOW)
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=cache
    )
    assert code == 0
    assert inner.calls == 1
    src = source_by_id(report, "orte")
    assert src["geocode"]["hit"] == 1
    assert src["geocode"]["cache_hit"] == 0
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW, geocoder=cache
    )
    assert code == 0
    assert inner.calls == 1
    src = source_by_id(report, "orte")
    assert src["geocode"]["hit"] == 1
    assert src["geocode"]["cache_hit"] == 1


def test_note_geocode_ignores_unknown_kind():
    class Weird:
        kind = "nope"
        from_cache = True

    assert _note_geocode(None, Weird()) is None  # type: ignore[arg-type]
    counts = {
        "hit": 1,
        "miss": 0,
        "ambiguous": 0,
        "implausible": 0,
        "error": 0,
        "cache_hit": 0,
    }
    assert _note_geocode(counts, Weird()) == counts  # type: ignore[arg-type]


def _follow_dates_instance(
    tmp_path: Path, listing_date: str, follow_selectors: str, detail: str
) -> tuple[Path, Path]:
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        f"<h2>Yoga</h2><span class='datum'>{listing_date}</span></article>",
        encoding="utf-8",
    )
    (fixtures / "detail.html").write_text(detail, encoding="utf-8")
    yml = FOLLOW_YML.replace('  start: "2026-08-28T10:00:00+02:00"\n', "").replace(
        '    detail: ".partial::html"\n',
        f'    detail: ".partial::html"\n{follow_selectors}',
    )
    if listing_date:
        yml = yml.replace(
            "  flags: ::attr(class)\n",
            "  flags: ::attr(class)\n  karte_datum: .datum\n",
        )
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "prog.yml", yml)
    return instance, fixtures


def test_follow_skip_keeps_the_time_read_from_the_detail_page(tmp_path: Path):
    instance, fixtures = _follow_dates_instance(
        tmp_path,
        "04.12.2026 – 24.12.2026",
        '    zeit: ".zeit"\n',
        "<div class='partial'><p>gratis</p></div><p class='zeit'>08:30 — 19:00 Uhr</p>",
    )
    assert run(instance, fixtures_dir=fixtures, force=True, now=NOW)[0] == 0
    first = _prog_yoga(instance)
    assert first["start"] == "2026-12-04T08:30:00+01:00"
    assert first["ende"] == "2026-12-24T19:00:00+01:00"

    (fixtures / "detail.html").unlink()
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    assert code == 0
    assert source_by_id(report, "prog")["health"] == "ok"
    later = _prog_yoga(instance)
    assert (later["start"], later["ende"]) == (first["start"], first["ende"])


def test_follow_skip_keeps_a_date_read_only_from_the_detail_page(tmp_path: Path):
    instance, fixtures = _follow_dates_instance(
        tmp_path,
        "",
        '    karte_datum: ".datum"\n',
        "<div class='partial'><p>gratis</p></div><p class='datum'>04.12.2026 19:00</p>",
    )
    assert run(instance, fixtures_dir=fixtures, force=True, now=NOW)[0] == 0
    first = _prog_yoga(instance)
    assert first["start"] == "2026-12-04T19:00:00+01:00"

    (fixtures / "detail.html").unlink()
    code, report = run(
        instance, fixtures_dir=fixtures, force=True, now=NOW + timedelta(hours=1)
    )
    entry = source_by_id(report, "prog")
    assert code == 0
    assert entry["errors"] == []
    assert entry["health"] == "ok"
    assert _prog_yoga(instance)["start"] == first["start"]


def test_unknown_treffpunkt_alerts_name_links_to_a_missing_treffpunkt(tmp_path: Path):
    from chreisplus.runner import unknown_treffpunkt_alerts

    data = tmp_path / "data"
    (data / "treffpunkte" / "orte").mkdir(parents=True)
    (data / "treffpunkte" / "orte" / "tp_da.json").write_text("{}", encoding="utf-8")
    kurse = data / "aktivitaeten" / "kurse"
    kurse.mkdir(parents=True)
    for name, tid in (("a", "tp_da"), ("b", "tp_weg"), ("c", None)):
        (kurse / f"ak_{name}.json").write_text(
            json.dumps({"external_id": f"kurse:{name}", "treffpunkt_id": tid}),
            encoding="utf-8",
        )

    alerts = unknown_treffpunkt_alerts(tmp_path)

    assert alerts == [
        {
            "kind": "treffpunkt_unbekannt",
            "severity": "warn",
            "source": "kurse",
            "treffpunkt_id": "tp_weg",
            "external_id": ["kurse:b"],
            "message": "kurse verweist auf tp_weg, das keine Quelle "
            "veröffentlicht (Einträge: 1)",
        }
    ]
