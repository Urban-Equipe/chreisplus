import json
from pathlib import Path

import pytest

from chreisplus.store.canonical import (
    delete_missing,
    load_entities,
    load_last_seen,
    upsert,
    write_last_seen,
)
from chreisplus.store.paths import entity_path


@pytest.fixture
def sample_doc() -> dict:
    return {
        "id": "tp_park",
        "external_id": "s:1",
        "slug": "park",
        "source": "s",
        "source_url": "https://example.org/park",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Spielplatz"},
        "adresse": "Teststrasse 1, 8000 Zürich",
        "lat": 47.37,
        "lon": 8.54,
        "kategorien": ["meet"],
        "ausserhalb_perimeter": False,
    }


def test_entity_path_treffpunkt_and_organisation(tmp_path: Path):
    tp = entity_path(tmp_path, "treffpunkt", "s", "tp_park")
    assert tp == tmp_path / "data" / "treffpunkte" / "s" / "tp_park.json"
    org = entity_path(tmp_path, "organisation", "s", "og_ignored")
    assert org == tmp_path / "data" / "organisationen" / "s.json"


def test_upsert_new_and_stable_second_write(tmp_path: Path, sample_doc: dict):
    r1 = upsert(tmp_path, sample_doc, "treffpunkt", "s")
    assert r1 == "new"
    path = entity_path(tmp_path, "treffpunkt", "s", sample_doc["id"])
    text1 = path.read_text(encoding="utf-8")
    assert "last_seen" not in json.loads(text1)

    r2 = upsert(
        tmp_path,
        {
            **sample_doc,
            "titel": {"de": "Park"},
            "id": "tp_other",
            "slug": "other",
            "first_seen": "2099-01-01T00:00:00+01:00",
        },
        "treffpunkt",
        "s",
    )
    assert r2 == "changed"
    loaded = json.loads(path.read_text(encoding="utf-8"))
    assert loaded["titel"] == {"de": "Park"}
    assert loaded["first_seen"] == sample_doc["first_seen"]
    assert loaded["id"] == sample_doc["id"]
    assert loaded["slug"] == sample_doc["slug"]
    assert "last_seen" not in loaded


def test_identical_second_upsert_is_unchanged(tmp_path: Path, sample_doc: dict):
    r1 = upsert(tmp_path, sample_doc, "treffpunkt", "s")
    assert r1 == "new"
    path = entity_path(tmp_path, "treffpunkt", "s", sample_doc["id"])
    before = path.read_bytes()

    r2 = upsert(tmp_path, dict(sample_doc), "treffpunkt", "s")

    assert r2 == "unchanged"
    assert path.read_bytes() == before


def test_manuell_not_overwritten(tmp_path: Path, sample_doc: dict):
    upsert(tmp_path, sample_doc, "treffpunkt", "s")
    path = entity_path(tmp_path, "treffpunkt", "s", sample_doc["id"])
    existing = json.loads(path.read_text(encoding="utf-8"))
    existing["manuell_bearbeitet"] = True
    path.write_text(
        json.dumps(existing, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )

    result = upsert(
        tmp_path,
        {**sample_doc, "titel": {"de": "Geändert"}},
        "treffpunkt",
        "s",
    )
    assert result == "skipped_manual"
    loaded = json.loads(path.read_text(encoding="utf-8"))
    assert loaded["titel"] == sample_doc["titel"]
    assert loaded["manuell_bearbeitet"] is True


def test_delete_missing(tmp_path: Path, sample_doc: dict):
    other = {
        **sample_doc,
        "id": "tp_other",
        "external_id": "s:2",
        "slug": "other",
        "titel": {"de": "Other"},
    }
    upsert(tmp_path, sample_doc, "treffpunkt", "s")
    upsert(tmp_path, other, "treffpunkt", "s")

    deleted = delete_missing(tmp_path, "treffpunkt", "s", {"s:1"})
    assert deleted == ["tp_other"]
    assert entity_path(tmp_path, "treffpunkt", "s", "tp_park").is_file()
    assert not entity_path(tmp_path, "treffpunkt", "s", "tp_other").is_file()


def test_organisation_index_includes_conducting_orgs(tmp_path: Path):
    register = {
        "id": "og_src",
        "external_id": "src:src",
        "slug": "src",
        "source": "src",
        "source_url": "https://example.org",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "name": "Quelle Org",
    }
    conducting = {
        **register,
        "id": "og_verein-abc12345",
        "external_id": "src:veranstalter:verein",
        "slug": "verein-abc12345",
        "name": "Verein",
    }
    base = tmp_path / "data" / "organisationen"
    base.mkdir(parents=True)
    (base / "src.json").write_text(
        json.dumps(register, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    extra = base / "src"
    extra.mkdir()
    (extra / "og_verein-abc12345.json").write_text(
        json.dumps(conducting, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    from chreisplus.store.canonical import load_index

    index = load_index(tmp_path, "organisation", "src")
    assert index["src:src"].name == "src.json"
    assert index["src:veranstalter:verein"].parent.name == "src"


def test_load_entities_joins_last_seen(tmp_path: Path, sample_doc: dict):
    upsert(tmp_path, sample_doc, "treffpunkt", "s")
    write_last_seen(tmp_path, {sample_doc["external_id"]: "2026-08-28T12:00:00+02:00"})

    entities = load_entities(tmp_path)
    assert len(entities) == 1
    assert entities[0]["external_id"] == sample_doc["external_id"]
    assert entities[0]["last_seen"] == "2026-08-28T12:00:00+02:00"
    on_disk = json.loads(
        entity_path(tmp_path, "treffpunkt", "s", sample_doc["id"]).read_text(
            encoding="utf-8"
        )
    )
    assert "last_seen" not in on_disk

    write_last_seen(tmp_path, {})
    entities2 = load_entities(tmp_path)
    assert entities2[0]["last_seen"] is None
    assert load_last_seen(tmp_path) == {}
