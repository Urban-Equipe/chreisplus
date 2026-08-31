import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import yaml

from chreisplus.runner import run
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.validate import validate_entity, validate_quelle

CORE = Path(__file__).resolve().parents[1]
BEISPIEL = CORE / "beispiel-stadt"
FIXTURES = CORE / "fixtures"
NOW = datetime(2026, 8, 31, 12, 0, tzinfo=timezone(timedelta(hours=2)))

AKTIVITAET_QUELLE = """\
id: gz-zh
name: GZ Zürich Aktivitäten
organisation:
  name: Zürcher Gemeinschaftszentren
  website: https://example.org
adapter: crawl
url: file:gz-zh-listing.json
frequenz: woechentlich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: .entry-title
  url: ::attr(data-link)
  sparten: .cat-title
  termine_html: a.dates::attr(data-content)
mapping:
  titel: title
  weblokalisierung: url
  kategorien: sparten
kategorien_mapping:
  Bewegung/Tanz: [make]
  Treffs/Gruppen: [meet]
defaults:
  kategorien: [meet]
pagination:
  wordpress_ajax:
    action: more_post_ajax
    type: angebote
    qty: 2000
lizenz: cc0
bildrechte: keine
aktiv: true
"""

TREFFPUNKT_QUELLE = """\
id: gz-zh-standorte
name: GZ Zürich Treffpunkte
organisation:
  name: Zürcher Gemeinschaftszentren
  website: https://example.org
adapter: crawl
url: file:gz-zh-standorte.html
frequenz: woechentlich
entitaet: treffpunkt
external_id: gz_slug
item_selector: li.standort
selectors:
  name: a.name
  gz_slug: ::attr(data-slug)
  address: .address
mapping:
  titel: name
  slug: gz_slug
  adresse: address
defaults:
  kategorien: [meet]
  lat: null
  lon: null
lizenz: cc0
bildrechte: keine
aktiv: true
"""

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
    "treffpunkte": "treffpunkt",
}


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(BEISPIEL / "kategorien.yml", instance / "kategorien.yml")
    shutil.copy2(
        BEISPIEL / "geo" / "quartiere.geojson",
        instance / "geo" / "quartiere.geojson",
    )
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "gz-zh.yml").write_text(
        AKTIVITAET_QUELLE, encoding="utf-8"
    )
    (instance / "quellen" / "gz-zh-standorte.yml").write_text(
        TREFFPUNKT_QUELLE, encoding="utf-8"
    )
    return instance, fixtures


def tree_bytes(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def test_offline_gz_sources_write_linked_valid_entities_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    assert all(source["status"] == "ok" for source in report["sources"]), report
    assert report["errors"] == [], report
    data = instance / "data"
    treffpunkte = [
        json.loads(path.read_text(encoding="utf-8"))
        for path in (data / "treffpunkte" / "gz-zh-standorte").glob("*.json")
    ]
    aktivitaeten = [
        json.loads(path.read_text(encoding="utf-8"))
        for path in (data / "aktivitaeten" / "gz-zh").glob("*.json")
    ]
    assert any(treffpunkt["id"] == "tp_gz-oerlikon" for treffpunkt in treffpunkte)
    assert aktivitaeten
    assert any(
        aktivitaet.get("wiederholung") or aktivitaet.get("start")
        for aktivitaet in aktivitaeten
    )
    assert any(
        aktivitaet.get("treffpunkt_id") == "tp_gz-oerlikon"
        for aktivitaet in aktivitaeten
    )

    allowed = load_kategorien(instance)
    for path in data.rglob("*.json"):
        folder = path.relative_to(data).parts[0]
        doc = json.loads(path.read_text(encoding="utf-8"))
        assert validate_entity(doc, FOLDER_TO_ENTITAET[folder], allowed) == [], path
    for path in sorted((instance / "quellen").glob("*.yml")):
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        assert validate_quelle(raw) == [], path

    before = tree_bytes(data)
    second_code, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(days=1),
    )

    assert second_code == 0, second_report
    assert tree_bytes(data) == before
