"""Opt-in smoke test against the live Zürich OpenData services.

CI never runs this: it needs ``CHREISPLUS_LIVE_OPENDATA=1`` and downloads the
real WFS responses plus the ~95 MiB playground photo archive. It exists to
catch drift the fixtures cannot see — renamed source fields, a moved archive,
or a download that no longer finishes inside the runner's media budget.
"""

from __future__ import annotations

import json
import math
import os
import shutil
from pathlib import Path

import pytest

from chreisplus.runner import run

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(
        os.environ.get("CHREISPLUS_LIVE_OPENDATA") != "1",
        reason="set CHREISPLUS_LIVE_OPENDATA=1",
    ),
]

REPO = Path(__file__).resolve().parents[3]
INSTANCE_ZUERICH = REPO / "instance-zuerich"
QUELLEN = ("stadt-zuerich-quartiertreff.yml", "stadt-zuerich-spielplaetze.yml")
BOUNDS = {"min_lat": 47.30, "max_lat": 47.45, "min_lon": 8.44, "max_lon": 8.63}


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
    return instance, fixtures


def load_docs(instance: Path, source_id: str) -> list[dict]:
    folder = instance / "data" / "treffpunkte" / source_id
    return [
        json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*.json")
    ]


def test_live_zuerich_opendata_sources_import_with_playground_images(tmp_path: Path):
    instance, fixtures = build_instance(tmp_path)

    code, report = run(instance, fixtures_dir=fixtures, force=True)

    assert code == 0, report
    sources = {source["id"]: source for source in report["sources"]}
    assert set(sources) == {
        "stadt-zuerich-quartiertreff",
        "stadt-zuerich-spielplaetze",
    }
    assert all(source["status"] == "ok" for source in sources.values()), report
    assert report["errors"] == [], report

    quartiertreffs = load_docs(instance, "stadt-zuerich-quartiertreff")
    spielplaetze = load_docs(instance, "stadt-zuerich-spielplaetze")
    assert quartiertreffs
    assert spielplaetze

    for docs, kategorie in (
        (quartiertreffs, "treffen"),
        (spielplaetze, "spielen"),
    ):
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

    # A merely reachable archive is not enough: only ``updated`` proves the
    # download finished inside the media budget and the plan was published, so
    # a chronic timeout fails here instead of silently shipping no images.
    media = sources["stadt-zuerich-spielplaetze"]["media"]
    assert media["status"] == "updated", report
    assert media["selected"] >= 1, report

    bilder_dir = instance / "data" / "bilder" / "stadt-zuerich-spielplaetze"
    with_image = [doc for doc in spielplaetze if doc.get("bilder")]
    assert with_image, report
    for doc in with_image:
        bild = doc["bilder"][0]
        assert bild["bild_herkunft"] == "open_data"
        name = bild["bild_url"].removeprefix("/bilder/stadt-zuerich-spielplaetze/")
        assert name and "/" not in name
        assert (bilder_dir / name).is_file()

    print(
        "\nlive OpenData Zürich:"
        f"\n  Quartiertreffs: {len(quartiertreffs)}"
        f"\n  Spielplätze: {len(spielplaetze)}"
        f"\n  Spielplätze mit Bild: {len(with_image)}"
        f"\n  media: {media}"
    )
