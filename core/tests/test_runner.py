import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from chreisplus.runner import run
from chreisplus.store.canonical import load_entities, load_last_seen
from chreisplus.store.serialize import write_json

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

MANUELL_YML = """\
id: crawl-src
name: Crawl
organisation:
  name: Crawl Org
adapter: manuell
url: file:unused.json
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


def read_document(instance: Path, external_id: str) -> dict:
    for path in (instance / "data" / "treffpunkte").rglob("*.json"):
        document = json.loads(path.read_text(encoding="utf-8"))
        if document["external_id"] == external_id:
            return document
    raise AssertionError(f"document not found: {external_id}")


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


def test_manuell_source_failed_with_alert(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "crawl.yml", MANUELL_YML)

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "crawl-src")
    assert src["status"] == "failed"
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
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "alert" for a in src["alerts"]
    )
    after = sorted(
        p.read_bytes() for p in (instance / "data" / "treffpunkte").rglob("*.json")
    )
    assert after == before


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
    assert any(
        a["kind"] == "zero_records" and a["severity"] == "warn" for a in src["alerts"]
    )
    assert (instance / "state" / "source_runs.json").is_file()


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
    assert source_by_id(report, "orte")["status"] == "ok"
    assert list((instance / "data" / "treffpunkte").rglob("*.json"))


def test_partial_failure_exit_0(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "crawl.yml", MANUELL_YML)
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
        instance, "orte.yml", ORTE_YML.replace("adapter: rest", "adapter: manuell")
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
