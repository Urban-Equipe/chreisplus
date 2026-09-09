import hashlib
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
OPENDATA = FIXTURES / "opendata"
QUELLEN = REPO / "instance-zuerich" / "quellen"
QUARTIERE = FIXTURES / "gz-zh-quartiere.geojson"
NOW = datetime(2026, 9, 9, 12, 0, tzinfo=timezone(timedelta(hours=2)))

# Only the three network endpoints are swapped; everything else in the two
# production YAMLs is exercised verbatim. Matching on the whole indented key
# keeps the media ``source_url`` — which carries the same archive URL — intact.
FETCH_URL_REPLACEMENTS = {
    "stadt-zuerich-quartiertreff.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Quartiertreff": (
            "url: file:opendata/quartiertreff.geojson"
        ),
    },
    "stadt-zuerich-spielplaetze.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/"
        "POI_oeffentliche_Spielplaetze": "url: file:opendata/spielplaetze.geojson",
        "  url: https://www.ogd.stadt-zuerich.ch/geoportal_data_static/"
        "fotos-der-spielplaetze.zip": ("  url: file:opendata/spielplaetze-bilder.zip"),
    },
}

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
    "treffpunkte": "treffpunkt",
}


def offline_quelle(name: str) -> str:
    replacements = FETCH_URL_REPLACEMENTS[name]
    used: set[str] = set()
    lines = []
    for line in (QUELLEN / name).read_text(encoding="utf-8").splitlines():
        prefix = next((p for p in replacements if line.startswith(p)), None)
        if prefix is None:
            lines.append(line)
            continue
        assert prefix not in used, f"{name}: fetch URL {prefix!r} is ambiguous"
        used.add(prefix)
        lines.append(replacements[prefix])
    assert used == set(replacements), f"{name}: fetch URLs not found"
    return "\n".join(lines) + "\n"


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(REPO / "instance-zuerich" / "kategorien.yml", instance)
    shutil.copy2(QUARTIERE, instance / "geo" / "quartiere.geojson")
    shutil.copytree(FIXTURES, fixtures)
    for name in FETCH_URL_REPLACEMENTS:
        (instance / "quellen" / name).write_text(offline_quelle(name), encoding="utf-8")
    return instance, fixtures


def tree_bytes(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def load_features(name: str) -> list[dict]:
    return json.loads((OPENDATA / name).read_text(encoding="utf-8"))["features"]


def load_docs(instance: Path, source_id: str) -> dict[str, dict]:
    folder = instance / "data" / "treffpunkte" / source_id
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def archive_image_name(source_id: str, key: str, archive_path: str) -> str:
    digest = hashlib.sha256(f"{key}\0{archive_path}".encode()).hexdigest()[:20]
    return f"{digest}.jpg"


def test_opendata_fixtures_are_self_contained():
    assert (OPENDATA / "quartiertreff.geojson").is_file()
    assert (OPENDATA / "spielplaetze.geojson").is_file()
    assert (OPENDATA / "spielplaetze-bilder.zip").is_file()
    total = sum(path.stat().st_size for path in OPENDATA.glob("*.zip"))
    assert total < 20 * 1024


def test_offline_zuerich_opendata_sources_import_idempotently(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)
    quartiertreff_features = load_features("quartiertreff.geojson")
    spielplatz_features = load_features("spielplaetze.geojson")

    code, report = run(instance, fixtures_dir=fixtures, force=True, now=NOW)

    assert code == 0, report
    assert {s["id"] for s in report["sources"]} == {
        "stadt-zuerich-quartiertreff",
        "stadt-zuerich-spielplaetze",
    }
    assert all(s["status"] == "ok" for s in report["sources"]), report
    assert report["errors"] == [], report

    quartiertreff_docs = load_docs(instance, "stadt-zuerich-quartiertreff")
    spielplatz_docs = load_docs(instance, "stadt-zuerich-spielplaetze")
    assert len(quartiertreff_docs) == len(quartiertreff_features)
    assert len(spielplatz_docs) == len(spielplatz_features)
    assert any(
        external_id.endswith(":qt-private") for external_id in quartiertreff_docs
    )
    assert any(external_id.endswith(":sp-private") for external_id in spielplatz_docs)
    assert {doc["kategorien"][0] for doc in quartiertreff_docs.values()} == {"treffen"}
    assert {doc["kategorien"][0] for doc in spielplatz_docs.values()} == {"spielen"}

    sources = {source["id"]: source for source in report["sources"]}
    assert sources["stadt-zuerich-quartiertreff"]["geo"] == {
        "resolved": len(quartiertreff_features),
        "unresolved": 0,
    }
    assert "media" not in sources["stadt-zuerich-quartiertreff"]
    assert sources["stadt-zuerich-spielplaetze"]["media"] == {
        "status": "updated",
        "matched": 3,
        "selected": 2,
        "missing": 1,
        "orphaned": 1,
        "invalid": 0,
    }

    allowed = load_kategorien(instance)
    data = instance / "data"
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
    assert all(s["status"] == "ok" for s in second_report["sources"]), second_report
    assert tree_bytes(data) == before


def test_offline_quartiertreff_record_keeps_every_structured_detail(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-quartiertreff")

    private = docs["stadt-zuerich-quartiertreff:qt-private"]
    assert private["titel"] == {"de": "Quartiertreff Baumgarten"}
    assert private["adresse"] == "Baumgartenstrasse 12"
    assert private["lat"] == 47.371559
    assert private["lon"] == 8.519942
    assert private["source_url"] == (
        "https://data.stadt-zuerich.ch/dataset/geo_quartiertreff"
    )
    assert private["beschreibung"] == {
        "de": (
            "Kontaktnummer für Vermietungen:\n"
            "044 412 86 00\n"
            "Mo bis Fr 10 - 13 / 16 - 19 Uhr"
        )
    }
    assert private["kontakt"] == {
        "website": "https://www.stadt-zuerich.ch/qt-baumgarten",
        "email": "qt.baumgarten@example.org",
        "telefonnummern": ["+41 44 412 83 83", "+41 44 412 86 00"],
    }
    assert private["oeffnungszeiten"] == [
        {
            "bezeichnung": {"de": "Gebäude"},
            "wochentage": {
                "montag": "09:00–17:00",
                "dienstag": "09:00–17:00",
                "mittwoch": "09:00–17:00",
                "donnerstag": "09:00–17:00",
                "freitag": "09:00–14:00",
                "samstag": "10:00–13:00",
                "sonntag": "10:00–13:00",
            },
        },
        {
            "bezeichnung": {"de": "Schalter"},
            "wochentage": {
                "montag": "09:00–12:00",
                "dienstag": "09:00–12:00",
                "mittwoch": "09:00–12:00",
                "donnerstag": "09:00–12:00",
                "freitag": "09:00–12:00",
                "samstag": "09:00–11:00",
                "sonntag": "09:00–11:00",
            },
        },
    ]
    assert private["merkmale"] == [
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Hindernisfreiheit"},
            "werte": [
                (
                    "1__https://www.ginto.guide/entries/"
                    "00000000-0000-0000-0000-000000000001"
                )
            ],
        },
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Behindertenparkplatz"},
            "werte": ["0"],
        },
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Infrastruktur"},
            "werte": ["Restaurant_Besuchenden-WC_Behinderten-WC_Raumvermietung;NULL"],
        },
    ]

    teilzeit = docs["stadt-zuerich-quartiertreff:qt-teilzeit"]
    assert teilzeit["oeffnungszeiten"] == [
        {
            "bezeichnung": {"de": "Gebäude"},
            "wochentage": {"dienstag": "14:00–18:00", "donnerstag": "14:00–18:00"},
        }
    ]
    assert teilzeit["kontakt"] == {
        "email": "qt.nordhalde@example.org",
        "telefonnummern": ["+41 44 415 68 68"],
    }
    assert teilzeit["merkmale"] == [
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Hindernisfreiheit"},
            "werte": ["0_"],
        }
    ]

    leer = docs["stadt-zuerich-quartiertreff:qt-leer"]
    assert "oeffnungszeiten" not in leer
    assert "kontakt" not in leer
    assert "merkmale" not in leer
    assert "beschreibung" not in leer


def test_offline_playground_media_lands_next_to_the_matching_records(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-spielplaetze")

    private = docs["stadt-zuerich-spielplaetze:sp-private"]
    # Natural order picks ``_2`` over ``_10`` and ``limit: 1`` keeps one image.
    expected_name = archive_image_name(
        "stadt-zuerich-spielplaetze",
        "sp-private",
        "sp-private/image/sp-private_Erismannhof_2.JPG.jpg",
    )
    assert private["bilder"] == [
        {
            "bild_url": f"/bilder/stadt-zuerich-spielplaetze/{expected_name}",
            "bild_quelle_url": (
                "https://www.ogd.stadt-zuerich.ch/geoportal_data_static/"
                "fotos-der-spielplaetze.zip"
            ),
            "bild_herkunft": "open_data",
        }
    ]
    assert private["merkmale"] == [
        {
            "gruppe": "zielgruppe",
            "bezeichnung": {"de": "Eignung"},
            "werte": ["0 - 5 Jahre"],
        },
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Spielgeräte"},
            "werte": ["Brettschaukel, Sandkasten, Kletteranlage mit Rutsche"],
        },
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Elemente"},
            "werte": ["Spiel- und Liegewiese"],
        },
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Infrastruktur"},
            "werte": ["Spielplatz"],
        },
        {
            "gruppe": "hinweis",
            "bezeichnung": {"de": "Besonderes"},
            "werte": ["Spielanlage im Innenhof"],
        },
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Hindernisfreiheit"},
            "werte": ["0__"],
        },
    ]

    ohne_adresse = docs["stadt-zuerich-spielplaetze:sp-ohne-adresse"]
    assert ohne_adresse["adresse"] is None
    assert ohne_adresse["lat"] == 47.360010
    assert len(ohne_adresse["bilder"]) == 1

    ohne_bild = docs["stadt-zuerich-spielplaetze:sp-ohne-bild"]
    assert "bilder" not in ohne_bild
    # ``_NULL`` is not a placeholder the shared normalisation knows, so the raw
    # source value is kept instead of being invented away.
    assert ohne_bild["merkmale"] == [
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Infrastruktur"},
            "werte": ["_NULL"],
        }
    ]

    bilder = instance / "data" / "bilder" / "stadt-zuerich-spielplaetze"
    stored = sorted(path.name for path in bilder.iterdir())
    assert len(stored) == 2
    assert expected_name in stored
    assert all(
        (bilder / name).read_bytes().startswith(b"\xff\xd8\xff") for name in stored
    )
