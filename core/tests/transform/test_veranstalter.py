from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import Source
from chreisplus.transform.pipeline import TransformError, transform_record
from chreisplus.transform.veranstalter import (
    VeranstalterResolver,
    parse_veranstalter_label,
    veranstalter_from_description,
    veranstalter_from_raw,
)

INSTANCE = Path(__file__).resolve().parents[3] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
NOW = "2026-09-14T12:00:00+02:00"


def test_parse_veranstalter_label_strips_prefix():
    assert parse_veranstalter_label("Veranstalter: Kulturhaus Helferei") == (
        "Kulturhaus Helferei"
    )


def test_veranstalter_from_description():
    text = "Ein Abend voller Musik.\nVeranstalter: Verein Beispiel\nEintritt frei."
    assert veranstalter_from_description(text) == "Verein Beispiel"


def test_ics_adapter_reads_organizer_cn():
    src = Source(
        id="kalender",
        name="Kalender",
        organisation={"name": "Kalender", "website": "https://example.org"},
        adapter="ics",
        url="file:organizer.ics",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={"titel": "summary"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    rows = fetch(src, FIXTURES)
    assert rows[0]["organizer"] == {
        "name": "KulturBox Höngg",
        "email": "info@kulturbox.example",
    }
    assert rows[1]["organizer"]["name"] == "Quartierzentrum Schütze"


def test_resolver_maps_named_veranstalter_not_quelle(tmp_path: Path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)
    raw = {"veranstalter": "KulturBox Höngg"}
    doc = {"titel": {"de": "Test"}, "weblokalisierung": "https://example.org/e"}
    updated, org_docs = resolver.apply_to_document(raw, doc)
    assert updated["organisation_id"] != f"og_{source.id}"
    assert len(org_docs) == 1
    assert org_docs[0]["name"] == "KulturBox Höngg"


def test_resolver_leaves_organisation_id_empty_without_hint(tmp_path: Path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv4.yml")
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)
    raw = {"uid": "x", "summary": "Ohne Veranstalter"}
    doc = {"titel": {"de": "Ohne"}, "weblokalisierung": "https://example.org/e"}
    updated, org_docs = resolver.apply_to_document(raw, doc)
    assert "organisation_id" not in updated or updated.get("organisation_id") is None
    assert org_docs == []


def test_resolver_reuses_source_register_org_when_names_match(tmp_path: Path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv4.yml")
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)
    qv_name = source.organisation["name"]
    raw = {"veranstalter": qv_name}
    doc = {"titel": {"de": "GV"}, "weblokalisierung": "https://example.org/e"}
    updated, org_docs = resolver.apply_to_document(raw, doc)
    assert updated["organisation_id"] == f"og_{source.id}"
    assert org_docs == []


def test_qv_zuerich1_fixture_row_gets_conducting_organisation_id(tmp_path: Path):
    from dataclasses import replace

    from chreisplus.adapters.registry import fetch

    source = load_quelle_file(INSTANCE / "quellen" / "qv-zuerich1.yml")
    rows = fetch(replace(source, url="file:qv-zuerich1-agenda.html"), FIXTURES)
    row = rows[0]
    assert veranstalter_from_raw(row)[0] == "Kulturhaus Helferei"
    result = transform_record(row, source, INSTANCE, now_iso=NOW)
    assert not isinstance(result, TransformError), result
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)
    updated, org_docs = resolver.apply_to_document(row, result.document)
    assert updated["organisation_id"] is not None
    assert updated["organisation_id"] != "og_qv-zuerich1"
    assert org_docs[0]["name"] == "Kulturhaus Helferei"
