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
GZ_QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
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
  flags: ::attr(class)
  sparten: .cat-title
  termine_html: a.dates::attr(data-content)
mapping:
  titel: title
  weblokalisierung: url
  kategorien: sparten
  beschreibung:
    join:
      - path: detail
        transform: html_text
      - path: facts_left
        transform: html_text
      - path: facts_right
        transform: html_text
    separator: "\\n"
  bilder:
    path: _media.bilder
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
follow:
  url: url
  selectors:
    detail: ".partial > .col-xl-8 > .row > .col-xl-6:nth-child(2)::html"
    facts_left: ".partial .col-lg-6:nth-child(1)::html"
    facts_right: ".partial .col-lg-6:nth-child(2)::html"
    image: "img.lozad::attr(data-src)"
  exclude:
    - .social-bookmark-icons
  required: false
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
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
  url: a::attr(href)
  gz_slug: ::attr(data-slug)
  address: .address
  image: img.lozad::attr(data-src)
mapping:
  titel: name
  weblokalisierung: url
  slug: gz_slug
  adresse: address
  lat: lat
  lon: lon
  bilder:
    path: _media.bilder
defaults:
  kategorien: [meet]
enrichments:
  - url: file:gz-zh-standorte-map.html
    item_selector: "#map .marker[data-lat][data-lng]"
    selectors:
      url: a::attr(href)
      lat: ::attr(data-lat)
      lon: ::attr(data-lng)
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
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 50
    max_total_bytes: 20971520
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
    "treffpunkte": "treffpunkt",
}


def test_offline_gz_geo_fixture_is_self_contained():
    assert GZ_QUARTIERE.is_file()


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(BEISPIEL / "kategorien.yml", instance / "kategorien.yml")
    shutil.copy2(
        GZ_QUARTIERE,
        instance / "geo" / "quartiere.geojson",
    )
    shutil.copytree(FIXTURES, fixtures)
    (instance / "quellen" / "gz-zh.yml").write_text(AKTIVITAET_QUELLE, encoding="utf-8")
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
    src = next(item for item in report["sources"] if item["id"] == "gz-zh-standorte")
    assert src["geo"] == {"resolved": 17, "unresolved": 0}
    assert src["alerts"] == []
    assert src["media"]["status"] == "updated"
    assert src["media"]["selected"] == 2
    assert len(treffpunkte) == 17
    assert all(
        treffpunkt["weblokalisierung"].startswith("https://example.org/gz-")
        for treffpunkt in treffpunkte
    )
    assert all(isinstance(treffpunkt["lat"], float) for treffpunkt in treffpunkte)
    assert all(
        treffpunkt["quartier"] == "GZ Testquartier" and treffpunkt["kreis"] == 99
        for treffpunkt in treffpunkte
    )
    treffpunkte_by_id = {treffpunkt["id"]: treffpunkt for treffpunkt in treffpunkte}
    expected_representatives = {
        "tp_gz-affoltern": {
            "titel": {"de": "GZ Affoltern"},
            "adresse": "Bodenacker 25, 8046 Zürich",
            "lat": 47.4245125,
            "lon": 8.510871899999984,
        },
        "tp_gz-leimbach": {
            "titel": {"de": "GZ Leimbach"},
            "adresse": "Rebenweg 6, 8041 Zürich",
            "lat": 47.32626760000001,
            "lon": 8.514247800000021,
        },
        "tp_gz-oerlikon": {
            "titel": {"de": "GZ Oerlikon"},
            "adresse": "Gubelstrasse 10, 8050 Zürich",
            "lat": 47.4078169,
            "lon": 8.545733700000028,
        },
        "tp_gz-witikon": {
            "titel": {"de": "GZ Witikon"},
            "adresse": "Witikonerstrasse 405, 8053 Zürich",
            "lat": 47.3600097,
            "lon": 8.594199300000014,
        },
    }
    for treffpunkt_id, expected in expected_representatives.items():
        assert {
            field: treffpunkte_by_id[treffpunkt_id][field] for field in expected
        } == expected
    affoltern = treffpunkte_by_id["tp_gz-affoltern"]
    bachwiesen = next(t for t in treffpunkte if t["id"] == "tp_gz-bachwiesen")
    assert affoltern["bilder"][0]["bild_herkunft"] == "quelle"
    assert affoltern["bilder"][0]["bild_url"].startswith("/bilder/gz-zh-standorte/")
    assert bachwiesen["bilder"][0]["bild_url"].startswith("/bilder/gz-zh-standorte/")
    for treffpunkt in (affoltern, bachwiesen):
        filename = treffpunkt["bilder"][0]["bild_url"].rsplit("/", 1)[1]
        assert (data / "bilder" / "gz-zh-standorte" / filename).is_file()
    assert "bilder" not in treffpunkte_by_id["tp_gz-oerlikon"]

    aktivitaeten_by_title = {
        aktivitaet["titel"]["de"]: aktivitaet for aktivitaet in aktivitaeten
    }
    assert aktivitaeten_by_title["Yoga"]["treffpunkt_id"] == "tp_gz-oerlikon"
    assert aktivitaeten_by_title["Spieltreff"]["treffpunkt_id"] == "tp_gz-affoltern"
    yoga = aktivitaeten_by_title["Yoga"]
    assert yoga["beschreibung"]["de"] == (
        "Im Sprach-Café üben.\nDaten\nmontags\nKosten\ngratis\nAnmeldung\nohne Anmeldung"
    )
    assert "Facebook" not in yoga["beschreibung"]["de"]
    spiel = aktivitaeten_by_title["Spieltreff"]
    assert spiel["beschreibung"]["de"] == (
        "Offener Treff zum Spielen.\nOrt\nSaal\nKosten\n5 Franken\nAnmeldung\nohne Anmeldung"
    )
    assert "Facebook" not in spiel["beschreibung"]["de"]
    assert yoga["bilder"][0]["bild_herkunft"] == "quelle"
    assert yoga["bilder"][0]["bild_url"].startswith("/bilder/gz-zh/")
    assert spiel["bilder"][0]["bild_herkunft"] == "quelle"
    yoga_file = yoga["bilder"][0]["bild_url"].rsplit("/", 1)[1]
    spiel_file = spiel["bilder"][0]["bild_url"].rsplit("/", 1)[1]
    assert (data / "bilder" / "gz-zh" / yoga_file).is_file()
    assert (data / "bilder" / "gz-zh" / spiel_file).is_file()
    assert any(
        aktivitaet.get("wiederholung") or aktivitaet.get("start")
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

    fingerprints = json.loads(
        (instance / "state" / "follow_fingerprints.json").read_text(encoding="utf-8")
    )
    assert fingerprints["gz-zh"]
    assert all(row["followed"] is True for row in fingerprints["gz-zh"].values())
    assert all(
        isinstance(row.get("selectors_hash"), str)
        for row in fingerprints["gz-zh"].values()
    )

    before = tree_bytes(data)
    detail_files = list(fixtures.glob("gz-*/angebote/*.html"))
    assert detail_files
    for path in detail_files:
        path.unlink()
    for path in fixtures.glob("gz-*/angebote/*.jpg"):
        path.unlink()

    second_code, second_report = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(days=1),
    )

    assert second_code == 0, second_report
    assert tree_bytes(data) == before
