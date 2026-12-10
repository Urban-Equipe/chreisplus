from dataclasses import replace
from pathlib import Path

import yaml

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.pipeline import TransformError, transform_record
from chreisplus.transform.validate import validate_entity, validate_quelle

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def test_recreazzz_repair_dates_come_from_the_cafe_page():
    source = load_quelle_file(INSTANCE / "quellen" / "repair-cafe-recreazzz.yml")
    assert source.entitaet == "aktivitaet"
    assert source.url.startswith("https://www.repair-cafe.ch/repaircafe/")

    rows = fetch(
        replace(source, url="file:werkstaetten/recreazzz-venue.html"), FIXTURES
    )
    assert [row["karte_datum"] for row in rows] == ["14.12.2026", "21.12.2026"]

    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        docs.append(result.document)
    assert docs[0]["titel"]["de"] == "Offene Reparaturwerkstatt"
    assert docs[0]["start"] == "2026-12-14T17:00:00+01:00"
    assert docs[0]["ende"] == "2026-12-14T21:00:00+01:00"
    assert docs[0]["adresse"] == "Neue Hard 12, 8005 Zürich"
    assert docs[0]["treffpunkt_id"] == "tp_recreazzz"
    assert docs[0]["kategorien"] == ["machen", "treffen"]
    assert "Reparatur" in docs[0]["beschreibung"]["de"]
    assert len({doc["id"] for doc in docs}) == 2


def test_reparaturia_events_use_the_cafe_as_title():
    source = load_quelle_file(INSTANCE / "quellen" / "repair-cafe-reparaturia.yml")
    rows = fetch(
        replace(source, url="file:werkstaetten/reparaturia-venue.html"), FIXTURES
    )
    assert source.follow is not None
    assert source.follow.refetch is True
    assert len(rows) == 1

    result = transform_record(rows[0], source, INSTANCE, now_iso=NOW)
    assert not isinstance(result, TransformError), result.message
    doc = result.document
    assert doc["titel"]["de"] == "Repair Café Reparaturia Oerlikon"
    assert doc["start"].startswith("2026-12-16T14:00:00")
    assert doc["ende"].startswith("2026-12-16T18:00:00")
    assert doc["adresse"] == "Jungstrasse 17, 8050 Zürich"
    assert doc["treffpunkt_id"] == "tp_reparaturia-oerlikon"
    # the slogan of the event opens the description
    assert doc["beschreibung"]["de"].startswith("Es weihnachtet")


def test_werkstaetten_treffpunkte_and_ressourcen_validate():
    allowed = load_kategorien(INSTANCE)
    treffpunkte = load_quelle_file(
        INSTANCE / "quellen" / "werkstaetten-treffpunkte.yml"
    )
    assert validate_quelle(_raw("werkstaetten-treffpunkte.yml")) == []
    slugs = []
    for row in fetch(treffpunkte, INSTANCE):
        result = transform_record(row, treffpunkte, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        slugs.append(result.document["slug"])
        assert result.document["id"] == f"tp_{result.document['slug']}"
    assert slugs == ["recreazzz", "reparaturia-oerlikon", "atelier-masswerk"]

    ressourcen = load_quelle_file(INSTANCE / "quellen" / "werkstaetten-ressourcen.yml")
    assert validate_quelle(_raw("werkstaetten-ressourcen.yml")) == []
    docs = {}
    for row in fetch(ressourcen, INSTANCE):
        result = transform_record(row, ressourcen, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        assert validate_entity(result.document, "ressource", allowed) == []
        docs[result.document["slug"]] = result.document
    assert len(docs) == 6
    assert docs["gz-buchegg-werkstatt"]["treffpunkt_id"] == "tp_gz-buchegg"
    assert docs["atelier-masswerk-werkstatt"]["treffpunkt_id"] == "tp_atelier-masswerk"
    assert docs["revamp-it"]["zugang"] == "auf_anfrage"
    assert docs["gz-buchegg-werkstatt"]["ressourcenart"] == "raeume"
    assert docs["quartiertreff-enge-werkstatt"]["kategorien"] == ["machen"]
    assert docs["gz-buchegg-werkstatt"]["zielgruppen"] == [
        "jugendliche",
        "familien",
        "erwachsene",
    ]
    assert docs["gz-hirzenbach-holzwerkstatt"]["zielgruppen"] == [
        "familien",
        "erwachsene",
    ]
    assert "zielgruppen" not in docs["revamp-it"]


def _raw(name: str) -> dict:
    return yaml.safe_load((INSTANCE / "quellen" / name).read_text(encoding="utf-8"))
