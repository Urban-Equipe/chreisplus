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

ARCHIVE_URL = (
    "https://www.ogd.stadt-zuerich.ch/geoportal_data_static/fotos-der-spielplaetze.zip"
)

# Only the network endpoints are swapped; everything else in the production
# YAMLs is exercised verbatim. Matching on the whole indented key keeps the
# media ``source_url`` — which carries the same archive URL — intact.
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
        "fotos-der-spielplaetze.zip": "  url: file:opendata/spielplaetze-bilder.zip",
    },
    "stadt-zuerich-park.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park": (
            "url: file:opendata/park.geojson"
        ),
    },
    "stadt-zuerich-jugendtreff.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff": (
            "url: file:opendata/jugendtreff.geojson"
        ),
    },
    "stadt-zuerich-nachbarschaftshilfe.yml": {
        "url: https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe": (
            "url: file:opendata/nachbarschaftshilfe.geojson"
        ),
    },
    "zuerich-tourismus.yml": {
        "url: https://www.zuerich.com/en/api/v2/data": (
            "url: file:opendata/zuerich-tourismus.json"
        ),
    },
}

FOLDER_TO_ENTITAET = {
    "aktivitaeten": "aktivitaet",
    "organisationen": "organisation",
    "ressourcen": "ressource",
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
    return _drop_fotos_block("\n".join(lines) + "\n")


def _drop_fotos_block(text: str) -> str:
    lines = []
    skipping = False
    for line in text.splitlines():
        if skipping:
            if line and not line[0].isspace():
                skipping = False
            else:
                continue
        if line.startswith("fotos:"):
            skipping = True
            continue
        lines.append(line)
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
    assets = instance / "quellen" / "assets"
    assets.mkdir()
    shutil.copy2(QUELLEN / "assets" / "nachbarschaft-zuerich.png", assets)
    return instance, fixtures


def tree_bytes(root: Path) -> dict[str, bytes]:
    return {
        str(path.relative_to(root)): path.read_bytes()
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def load_features(name: str) -> list[dict]:
    return json.loads((OPENDATA / name).read_text(encoding="utf-8"))["features"]


def load_docs(
    instance: Path, source_id: str, folder: str = "treffpunkte"
) -> dict[str, dict]:
    folder = instance / "data" / folder / source_id
    docs = [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]
    return {doc["external_id"]: doc for doc in docs}


def load_folder(instance: Path, folder: str = "treffpunkte") -> list[dict]:
    root = instance / "data" / folder
    if not root.is_dir():
        return []
    return [
        json.loads(path.read_text(encoding="utf-8"))
        for path in root.rglob("*.json")
        if path.is_file()
    ]


def doc_covering(docs: list[dict], external_id: str) -> dict:
    for doc in docs:
        if doc.get("external_id") == external_id:
            return doc
        for quelle in doc.get("quellen") or []:
            if quelle.get("external_id") == external_id:
                return doc
    raise AssertionError(external_id)


def archive_image_name(source_id: str, key: str, archive_path: str) -> str:
    digest = hashlib.sha256(f"{key}\0{archive_path}".encode()).hexdigest()[:20]
    return f"{digest}.jpg"


def merkmal(doc: dict, gruppe: str, label: str) -> list[str] | None:
    for entry in doc.get("merkmale", []):
        if entry["gruppe"] == gruppe and entry["bezeichnung"]["de"] == label:
            return entry["werte"]
    return None


def test_opendata_fixtures_are_self_contained():
    assert (OPENDATA / "quartiertreff.geojson").is_file()
    assert (OPENDATA / "spielplaetze.geojson").is_file()
    assert (OPENDATA / "spielplaetze-bilder.zip").is_file()
    assert (OPENDATA / "park.geojson").is_file()
    assert (OPENDATA / "jugendtreff.geojson").is_file()
    assert (OPENDATA / "nachbarschaftshilfe.geojson").is_file()
    assert (OPENDATA / "zuerich-tourismus.json").is_file()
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
        "stadt-zuerich-park",
        "stadt-zuerich-jugendtreff",
        "stadt-zuerich-nachbarschaftshilfe",
        "zuerich-tourismus",
    }
    assert all(s["status"] == "ok" for s in report["sources"]), report
    assert report["errors"] == [], report
    assert report["dedup"]["clusters"] >= 1
    assert report["dedup"]["merged_members"] >= 2

    quartiertreff_docs = load_docs(instance, "stadt-zuerich-quartiertreff")
    spielplatz_docs = load_docs(instance, "stadt-zuerich-spielplaetze")
    park_docs = load_docs(instance, "stadt-zuerich-park")
    tourismus_docs = load_docs(instance, "zuerich-tourismus")
    treffpunkte = load_folder(instance)
    jugend_docs = load_docs(instance, "stadt-zuerich-jugendtreff")
    nachbar_docs = load_docs(
        instance, "stadt-zuerich-nachbarschaftshilfe", "ressourcen"
    )
    assert len(quartiertreff_docs) == len(quartiertreff_features)
    assert len(spielplatz_docs) == len(spielplatz_features)
    park_keys = {
        f"stadt-zuerich-park:{feature['properties']['poi_id']}"
        for feature in load_features("park.geojson")
    }
    published_keys = {doc["external_id"] for doc in treffpunkte}
    for doc in treffpunkte:
        for quelle in doc.get("quellen") or []:
            published_keys.add(quelle["external_id"])
    assert park_keys <= published_keys
    letten = doc_covering(treffpunkte, "stadt-zuerich-park:pk-private")
    assert letten is doc_covering(treffpunkte, "zuerich-tourismus:zt-letten")
    assert {q["source"] for q in letten["quellen"]} == {
        "stadt-zuerich-park",
        "zuerich-tourismus",
    }
    assert "spielen" in letten["kategorien"]
    assert len(tourismus_docs) + len(park_docs) == 6
    assert len(jugend_docs) == len(load_features("jugendtreff.geojson"))
    assert len(nachbar_docs) == len(load_features("nachbarschaftshilfe.geojson"))
    assert any(
        external_id.endswith(":qt-private") for external_id in quartiertreff_docs
    )
    assert any(external_id.endswith(":sp-private") for external_id in spielplatz_docs)
    assert any(external_id.endswith(":pk-private") for external_id in published_keys)
    assert any(external_id.endswith(":jt-private") for external_id in jugend_docs)
    assert any(external_id.endswith(":nh-private") for external_id in nachbar_docs)
    assert {doc["kategorien"][0] for doc in quartiertreff_docs.values()} == {"treffen"}
    assert {doc["kategorien"][0] for doc in spielplatz_docs.values()} == {"spielen"}
    assert {doc["kategorien"][0] for doc in park_docs.values()} == {"spielen"}
    assert {doc["kategorien"][0] for doc in jugend_docs.values()} == {"treffen"}
    assert {doc["ressourcenart"] for doc in nachbar_docs.values()} == {"unterstuetzung"}
    assert {doc["zugang"] for doc in nachbar_docs.values()} == {"auf_anfrage"}
    assert {doc.get("weblokalisierung") for doc in nachbar_docs.values()} == {
        "https://www.stadt-zuerich.ch/nachbarschaftshilfe-wiedikon",
        None,
    }
    # Located Nachbarschaftshilfen get their Quartier like Treffpunkte do.
    assert all(
        "quartier" in doc for doc in nachbar_docs.values() if doc.get("lat") is not None
    )

    sources = {source["id"]: source for source in report["sources"]}
    assert sources["stadt-zuerich-quartiertreff"]["geo"] == {
        "resolved": len(quartiertreff_features),
        "unresolved": 0,
    }
    assert "media" not in sources["stadt-zuerich-quartiertreff"]
    assert "media" not in sources["stadt-zuerich-park"]
    assert "media" not in sources["stadt-zuerich-jugendtreff"]
    assert "media" not in sources["stadt-zuerich-nachbarschaftshilfe"]
    assert sources["zuerich-tourismus"]["geo"]["unresolved"] == 0
    assert sources["zuerich-tourismus"]["geo"]["resolved"] == 4
    assert not any(doc["external_id"].endswith(":zt-jungfrau") for doc in treffpunkte)
    assert sources["zuerich-tourismus"]["media"]["status"] == "updated"
    assert sources["zuerich-tourismus"]["media"]["selected"] == 1
    assert sources["zuerich-tourismus"]["media"]["missing"] == 3
    markt = doc_covering(treffpunkte, "zuerich-tourismus:zt-markt")
    assert markt["bilder"]
    assert markt["bilder"][0]["bild_herkunft"] == "quelle"
    assert markt["bilder"][0]["bild_lizenz"] == "urheberrecht-vorbehalten"
    markt_name = markt["bilder"][0]["bild_url"].removeprefix(
        "/bilder/zuerich-tourismus/"
    )
    assert (instance / "data" / "bilder" / "zuerich-tourismus" / markt_name).is_file()
    wiedikon = nachbar_docs["stadt-zuerich-nachbarschaftshilfe:nh-private"]
    assert wiedikon["titel"] == {"de": "Nachbarschaftshilfe Wiedikon"}
    assert wiedikon["beschreibung"] == {"de": "Nachbarschaftshilfe im Quartier."}
    idaplatz = nachbar_docs["stadt-zuerich-nachbarschaftshilfe:nh-ohne-adresse"]
    assert idaplatz["titel"] == {"de": "Nachbarschaftshilfe Idaplatz"}
    assert "beschreibung" not in idaplatz
    for doc in nachbar_docs.values():
        assert doc["lizenz"] == "cc0"
        assert doc["kategorien"] == []
    assert sources["stadt-zuerich-park"]["geo"]["unresolved"] == 0
    assert sources["stadt-zuerich-jugendtreff"]["geo"]["unresolved"] == 0
    assert sources["stadt-zuerich-nachbarschaftshilfe"]["geo"]["unresolved"] == 0
    assert sources["stadt-zuerich-spielplaetze"]["media"] == {
        "status": "updated",
        "matched": 3,
        "selected": 2,
        "missing": 2,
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
    assert private["adresse"] == "Baumgartenstrasse 12, 8003 Zürich"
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
        # The flag code becomes words, the Ginto address its own link and the
        # parking plus the WC from the infrastructure list facts on site.
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Zugang"},
            "werte": ["Hindernisfrei"],
        },
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Vor Ort"},
            "werte": [
                "Parkplatz für Menschen mit Behinderung",
                "Rollstuhlgängiges WC",
            ],
        },
        {
            "gruppe": "zugaenglichkeit",
            "bezeichnung": {"de": "Weitere Angaben"},
            "werte": [
                ("https://www.ginto.guide/entries/00000000-0000-0000-0000-000000000001")
            ],
        },
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Infrastruktur"},
            # The trailing ";NULL" sentinel segment is gone, the real segment
            # keeps its exact spelling.
            "werte": ["Restaurant_Besuchenden-WC_Behinderten-WC_Raumvermietung"],
        },
        {
            "gruppe": "hinweis",
            "bezeichnung": {"de": "Betriebsferien Gebäude"},
            "werte": ["Ja"],
        },
        {
            "gruppe": "hinweis",
            "bezeichnung": {"de": "Anreise (ZVV)"},
            "werte": [
                "Baumgartenstrasse 12",
                (
                    "https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html"
                    "?toname=Baumgartenstrasse%2012"
                ),
            ],
        },
    ]

    teilzeit = docs["stadt-zuerich-quartiertreff:qt-teilzeit"]
    assert teilzeit["adresse"] == "Nordhaldenstrasse 4, 8050 Zürich"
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
    # "0" means "no disabled parking", ";NULL" means "no infrastructure" and
    # the flag "0_" says nothing, so none of them leaves a noisy entry behind.
    assert merkmal(teilzeit, "zugaenglichkeit", "Vor Ort") is None
    assert merkmal(teilzeit, "ausstattung", "Infrastruktur") is None
    assert merkmal(teilzeit, "hinweis", "Betriebsferien Gebäude") is None
    assert merkmal(teilzeit, "zugaenglichkeit", "Zugang") is None
    assert not any(
        entry["gruppe"] == "zugaenglichkeit" for entry in teilzeit["merkmale"]
    )

    leer = docs["stadt-zuerich-quartiertreff:qt-leer"]
    assert leer["adresse"] == "Rebenweg 6, 8041 Zürich"
    assert "oeffnungszeiten" not in leer
    assert "kontakt" not in leer
    assert "beschreibung" not in leer
    # "NULL;NULL" is a placeholder spelling, not content.
    assert "merkmale" not in leer


def test_offline_park_record_keeps_every_structured_detail(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)
    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-park")
    private = doc_covering(load_folder(instance), "stadt-zuerich-park:pk-private")
    assert private["titel"] == {"de": "Park am Letten"}
    assert private["adresse"] == "Lettenstrasse 10, 8006 Zürich"
    assert private["source_url"] in {
        "https://data.stadt-zuerich.ch/dataset/geo_park",
        "https://www.zuerich.com/en/open-data-version-20",
    }
    assert "spielen" in private["kategorien"]
    assert private["kontakt"]["website"] in {
        "https://www.stadt-zuerich.ch/park-letten",
        "https://www.zuerich.com/park-am-letten",
    }
    assert any(
        plan["bezeichnung"]["de"] == "Gebäude"
        for plan in private.get("oeffnungszeiten", [])
    )
    assert merkmal(private, "zugaenglichkeit", "Vor Ort") == [
        "Parkplatz für Menschen mit Behinderung"
    ]
    assert merkmal(private, "zugaenglichkeit", "Zugang") == ["Hindernisfrei"]
    leer = docs["stadt-zuerich-park:pk-leer"]
    assert "oeffnungszeiten" not in leer
    assert "merkmale" not in leer
    ohne = docs["stadt-zuerich-park:pk-ohne-adresse"]
    assert ohne["adresse"] == "Sihlpromenade, 8004 Zürich"
    # Per-need codes: 1 and 2 become words, every "-1" is left out.
    zugaenglichkeit = [
        (entry["bezeichnung"]["de"], entry["werte"])
        for entry in ohne["merkmale"]
        if entry["gruppe"] == "zugaenglichkeit"
    ]
    assert zugaenglichkeit == [
        ("Rollstuhl", ["Zugänglich"]),
        ("Gehbehinderung", ["Teilweise zugänglich"]),
    ]
    # Parks spell the holiday flag J/N instead of 1/0.
    assert merkmal(ohne, "hinweis", "Betriebsferien Gebäude") == ["Ja"]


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
            "bild_quelle_url": ARCHIVE_URL,
            "bild_herkunft": "open_data",
            "bild_urheber": "Stadt Zürich",
            "bild_lizenz": "cc0",
        }
    ]

    ohne_adresse = docs["stadt-zuerich-spielplaetze:sp-ohne-adresse"]
    assert len(ohne_adresse["bilder"]) == 1

    ohne_bild = docs["stadt-zuerich-spielplaetze:sp-ohne-bild"]
    assert "bilder" not in ohne_bild

    bilder = instance / "data" / "bilder" / "stadt-zuerich-spielplaetze"
    stored = sorted(path.name for path in bilder.iterdir())
    assert len(stored) == 2
    assert expected_name in stored
    assert all(
        (bilder / name).read_bytes().startswith(b"\xff\xd8\xff") for name in stored
    )


def test_offline_playground_details_are_cleaned_and_merged(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-spielplaetze")

    private = docs["stadt-zuerich-spielplaetze:sp-private"]
    assert private["adresse"] == "Erismannstrasse 2-16, 8004"
    assert private["beschreibung"] == {"de": "Spielanlage im Innenhof"}
    assert private["merkmale"] == [
        {
            "gruppe": "zielgruppe",
            "bezeichnung": {"de": "Eignung"},
            "werte": ["0 - 5 Jahre"],
        },
        {
            "gruppe": "hinweis",
            "bezeichnung": {"de": "Art der Anlage"},
            "werte": ["Spielplatz"],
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
            # Both source fields feed one label, the markup became a line break
            # and the ";NULL" segment is gone.
            "werte": ["Parkplatz", "Kiosk\nBancomat"],
        },
        {
            "gruppe": "hinweis",
            "bezeichnung": {"de": "Anreise (ZVV)"},
            "werte": [
                (
                    "https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html"
                    "?toname=Erismannstrasse%202-16"
                )
            ],
        },
    ]

    # Without its own ``adresse`` the street plus postcode and place still give
    # a usable full address.
    ohne_adresse = docs["stadt-zuerich-spielplaetze:sp-ohne-adresse"]
    assert ohne_adresse["adresse"] == "Waldrandweg, 8053 Zürich"
    assert "beschreibung" not in ohne_adresse
    assert ohne_adresse["lat"] == 47.360010
    assert merkmal(ohne_adresse, "hinweis", "Art der Anlage") == [
        "Spielplatz in Badeanlage"
    ]

    # "_NULL" is a placeholder spelling, so nothing is left to show.
    ohne_bild = docs["stadt-zuerich-spielplaetze:sp-ohne-bild"]
    assert ohne_bild["adresse"] == "Bodenacker 25, 8046"
    assert "merkmale" not in ohne_bild


def test_offline_doubled_playground_name_is_folded_before_title_and_slug(
    tmp_path: Path,
):
    instance, fixtures = build_instance(tmp_path)

    run(instance, fixtures_dir=fixtures, force=True, now=NOW)
    docs = load_docs(instance, "stadt-zuerich-spielplaetze")

    doppelt = docs["stadt-zuerich-spielplaetze:sp-doppelt"]
    digest = hashlib.sha256(b"stadt-zuerich-spielplaetze:sp-doppelt").hexdigest()[:8]
    assert doppelt["titel"] == {"de": "TC Mythenquai 2"}
    assert doppelt["slug"] == f"tc-mythenquai-2-{digest}"
    assert doppelt["id"] == f"tp_tc-mythenquai-2-{digest}"
    # Without any address component the required field stays present and empty
    # instead of dropping out of the document.
    assert doppelt["adresse"] is None
    assert merkmal(doppelt, "hinweis", "Art der Anlage") == ["Spielplatz"]

    second_code, _ = run(
        instance,
        fixtures_dir=fixtures,
        force=True,
        now=NOW + timedelta(days=1),
    )
    after = load_docs(instance, "stadt-zuerich-spielplaetze")

    assert second_code == 0
    assert after["stadt-zuerich-spielplaetze:sp-doppelt"]["id"] == doppelt["id"]
    assert after["stadt-zuerich-spielplaetze:sp-doppelt"]["slug"] == doppelt["slug"]
