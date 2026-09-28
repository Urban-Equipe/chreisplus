"""Opt-in smoke test against the live Zürich OpenData services.

CI never runs this: it needs ``CHREISPLUS_LIVE_OPENDATA=1`` and downloads the
real WFS responses plus the ~95 MiB playground photo archive. It exists to
catch drift the fixtures cannot see — renamed source fields, a moved archive,
or a download that no longer finishes inside the runner's media budget.

The floors below sit far under what the sources deliver today, so ordinary
editorial churn does not trip them while a collapsed dataset or a broken
mapping still does. Observed record counts on 15 September 2026:
Quartiertreff 29, Spielplätze 188, Spielplätze mit Bild 128; Park 126
records (kontakt 97, merkmale 126, adresse 126); Jugendtreff 15;
Nachbarschaftshilfe 16 (kontakt 15). Overlapping POIs across Park,
Jugendtreff, Spielplätze, and other layers are expected; overlapping POIs
may be merged by the pipeline when they match the dedup rules; this live
test does not assert merge counts.
"""

from __future__ import annotations

import json
import math
import os
import shutil
from pathlib import Path

import pytest

from chreisplus.runner import run
from chreisplus.transform.mapping import collapse_doubled_text
from chreisplus.transform.normalize import NULL_MARKERS

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(
        os.environ.get("CHREISPLUS_LIVE_OPENDATA") != "1",
        reason="set CHREISPLUS_LIVE_OPENDATA=1",
    ),
]

REPO = Path(__file__).resolve().parents[3]
INSTANCE_ZUERICH = REPO / "instance-zuerich"
QUARTIERTREFF = "stadt-zuerich-quartiertreff"
SPIELPLAETZE = "stadt-zuerich-spielplaetze"
PARK = "stadt-zuerich-park"
JUGENDTREFF = "stadt-zuerich-jugendtreff"
NACHBARSCHAFTSHILFE = "stadt-zuerich-nachbarschaftshilfe"
QUELLEN = (
    f"{QUARTIERTREFF}.yml",
    f"{SPIELPLAETZE}.yml",
    f"{PARK}.yml",
    f"{JUGENDTREFF}.yml",
    f"{NACHBARSCHAFTSHILFE}.yml",
)
BOUNDS = {"min_lat": 47.30, "max_lat": 47.45, "min_lon": 8.44, "max_lon": 8.63}
WEEKDAYS = {
    "montag",
    "dienstag",
    "mittwoch",
    "donnerstag",
    "freitag",
    "samstag",
    "sonntag",
}
BEREICHE = {"Gebäude", "Schalter"}
GRUPPEN = {"ausstattung", "zielgruppe", "zugaenglichkeit", "hinweis"}

# Conservative floors, roughly two thirds of the observed stock.
FLOORS = {
    QUARTIERTREFF: {"records": 20, "kontakt": 20, "merkmale": 20, "adresse": 20},
    SPIELPLAETZE: {"records": 120, "kontakt": 120, "merkmale": 120, "adresse": 120},
    PARK: {"records": 84, "kontakt": 64, "merkmale": 84, "adresse": 84},
    JUGENDTREFF: {"records": 10, "kontakt": 10, "merkmale": 10, "adresse": 10},
    NACHBARSCHAFTSHILFE: {
        "records": 10,
        "kontakt": 10,
        "merkmale": 10,
        "adresse": 10,
    },
}
IMAGE_FLOOR = 100


def build_instance(tmp_path: Path) -> tuple[Path, Path]:
    instance = tmp_path / "instance"
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir(parents=True)
    (instance / "geo").mkdir(parents=True)
    (instance / "quellen").mkdir()
    shutil.copy2(INSTANCE_ZUERICH / "kategorien.yml", instance)
    shutil.copy2(
        INSTANCE_ZUERICH / "geo" / "quartiere.geojson",
        instance / "geo" / "quartiere.geojson",
    )
    for name in QUELLEN:
        shutil.copy2(INSTANCE_ZUERICH / "quellen" / name, instance / "quellen" / name)
    shutil.copytree(
        INSTANCE_ZUERICH / "quellen" / "assets",
        instance / "quellen" / "assets",
    )
    return instance, fixtures


def load_docs(instance: Path, source_id: str) -> list[dict]:
    folder = instance / "data" / "treffpunkte" / source_id
    return [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]


def assert_identity_is_sound(docs: list[dict], kategorie: str) -> None:
    external_ids = [doc["external_id"] for doc in docs]
    assert all(external_id.strip() for external_id in external_ids)
    assert len(set(external_ids)) == len(external_ids)
    assert {doc["kategorien"][0] for doc in docs} == {kategorie}
    for doc in docs:
        lat, lon = doc["lat"], doc["lon"]
        assert isinstance(lat, float) and math.isfinite(lat), doc["external_id"]
        assert isinstance(lon, float) and math.isfinite(lon), doc["external_id"]
        assert BOUNDS["min_lat"] <= lat <= BOUNDS["max_lat"], doc["external_id"]
        assert BOUNDS["min_lon"] <= lon <= BOUNDS["max_lon"], doc["external_id"]


def assert_titles_and_addresses_are_clean(docs: list[dict]) -> None:
    for doc in docs:
        titel = doc["titel"]["de"]
        assert titel.strip() == titel and titel, doc["external_id"]
        assert collapse_doubled_text(titel) == titel, doc["external_id"]
        adresse = doc["adresse"]
        assert adresse is None or (
            adresse.strip() == adresse and adresse and not adresse.startswith(",")
        ), doc["external_id"]


def assert_details_carry_no_placeholders_or_markup(docs: list[dict]) -> None:
    for doc in docs:
        for eintrag in doc.get("merkmale", []):
            assert eintrag["gruppe"] in GRUPPEN, doc["external_id"]
            assert eintrag["bezeichnung"]["de"].strip(), doc["external_id"]
            assert eintrag["werte"], doc["external_id"]
            for wert in eintrag["werte"]:
                assert wert.strip().lower() not in NULL_MARKERS, doc["external_id"]
                assert "<br" not in wert.lower(), doc["external_id"]
        for plan in doc.get("oeffnungszeiten", []):
            # No population floor here: the live weekday columns currently hold
            # only "n.a." plus one all-"closed" record, so a floor would flag
            # editorial reality rather than a defect. The structural check still
            # fails loudly if a schedule ever ships without usable weekdays,
            # which is what the ``when`` guards exist to prevent.
            assert plan["bezeichnung"]["de"] in BEREICHE, doc["external_id"]
            assert plan["wochentage"], doc["external_id"]
            assert set(plan["wochentage"]) <= WEEKDAYS, doc["external_id"]
            assert all(plan["wochentage"].values()), doc["external_id"]
        kontakt = doc.get("kontakt")
        if kontakt is not None:
            assert kontakt, doc["external_id"]
            assert set(kontakt) <= {"website", "email", "telefonnummern"}
            assert kontakt.get("telefonnummern") != []


def test_live_zuerich_opendata_sources_import_with_playground_images(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True)

    assert code == 0, report
    sources = {source["id"]: source for source in report["sources"]}
    assert set(sources) == {
        QUARTIERTREFF,
        SPIELPLAETZE,
        PARK,
        JUGENDTREFF,
        NACHBARSCHAFTSHILFE,
    }
    assert all(source["status"] == "ok" for source in sources.values()), report
    assert report["errors"] == [], report

    docs = {source_id: load_docs(instance, source_id) for source_id in sources}
    observed: dict[str, dict[str, int]] = {}
    for source_id, kategorie in (
        (QUARTIERTREFF, "treffen"),
        (SPIELPLAETZE, "spielen"),
        (PARK, "spielen"),
        (JUGENDTREFF, "treffen"),
        (NACHBARSCHAFTSHILFE, "lernen"),
    ):
        entries = docs[source_id]
        assert_identity_is_sound(entries, kategorie)
        assert_titles_and_addresses_are_clean(entries)
        assert_details_carry_no_placeholders_or_markup(entries)
        counts = {
            "records": len(entries),
            "kontakt": sum(1 for doc in entries if doc.get("kontakt")),
            "merkmale": sum(1 for doc in entries if doc.get("merkmale")),
            "adresse": sum(1 for doc in entries if doc.get("adresse")),
            "oeffnungszeiten": sum(1 for doc in entries if doc.get("oeffnungszeiten")),
        }
        observed[source_id] = counts
        for field, floor in FLOORS[source_id].items():
            assert counts[field] >= floor, (source_id, field, counts)
    assert "media" not in sources[PARK]
    assert "media" not in sources[JUGENDTREFF]
    nachbar_media = sources[NACHBARSCHAFTSHILFE]["media"]
    assert nachbar_media["status"] == "updated", report
    assert nachbar_media["selected"] == len(docs[NACHBARSCHAFTSHILFE]), report
    assert nachbar_media["missing"] == 0, report
    logo = (
        instance
        / "data"
        / "bilder"
        / NACHBARSCHAFTSHILFE
        / "nachbarschaft-zuerich.png"
    )
    assert logo.is_file()
    for doc in docs[NACHBARSCHAFTSHILFE]:
        titel = doc["titel"]["de"]
        assert "NBH" not in titel or "Nachbarschaftshilfe" in titel
        folded = titel.replace("Nachbarschaftshilfe", "")
        assert "NBH" not in folded, doc["external_id"]
        assert doc["bilder"] == [
            {
                "bild_url": f"/bilder/{NACHBARSCHAFTSHILFE}/nachbarschaft-zuerich.png",
                "bild_herkunft": "erlaubnis",
            }
        ]

    # A merely reachable archive is not enough: only ``updated`` proves the
    # download finished inside the media budget and the plan was published, so
    # a chronic timeout fails here instead of silently shipping no images.
    media = sources[SPIELPLAETZE]["media"]
    assert media["status"] == "updated", report
    assert media["selected"] >= IMAGE_FLOOR, report

    bilder_dir = instance / "data" / "bilder" / SPIELPLAETZE
    with_image = [doc for doc in docs[SPIELPLAETZE] if doc.get("bilder")]
    assert len(with_image) >= IMAGE_FLOOR, report
    for doc in with_image:
        bild = doc["bilder"][0]
        assert bild["bild_herkunft"] == "open_data"
        name = bild["bild_url"].removeprefix(f"/bilder/{SPIELPLAETZE}/")
        assert name and "/" not in name
        assert (bilder_dir / name).is_file()

    print(
        "\nlive OpenData Zürich:"
        f"\n  Quartiertreffs: {observed[QUARTIERTREFF]}"
        f"\n  Spielplätze: {observed[SPIELPLAETZE]}"
        f"\n  Parks: {observed[PARK]}"
        f"\n  Jugendtreffs: {observed[JUGENDTREFF]}"
        f"\n  Nachbarschaftshilfe: {observed[NACHBARSCHAFTSHILFE]}"
        f"\n  Spielplätze mit Bild: {len(with_image)}"
        f"\n  media: {media}"
    )
