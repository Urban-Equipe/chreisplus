import json

import pytest

from chreisplus.transform.validate import (
    SCHEMAS_DIR,
    validate_entity,
    validate_quelle,
)
from chreisplus.transform.zielgruppen_map import (
    ZIELGRUPPEN,
    apply_zielgruppen_mapping,
    validate_zielgruppen_config,
)

MAPPING = {
    r"Kinder|Kids|ab \d+ Jahren": "kinder",
    r"Jugend|Teens": ["jugendliche"],
    "Familie": "familien",
    r"Senior|60\+|Alter": "senioren",
    "Erwachsene": "erwachsene",
}


def test_keywords_map_case_insensitively_and_sort_canonically():
    result = apply_zielgruppen_mapping(
        "Senioren, kids, Teens, Erwachsene, Familien", MAPPING, None
    )
    assert result == [
        "kinder",
        "jugendliche",
        "familien",
        "erwachsene",
        "senioren",
    ]


def test_list_input_and_age_range_rule():
    assert apply_zielgruppen_mapping(["ab 6 Jahren", "60+"], MAPPING, None) == [
        "kinder",
        "senioren",
    ]


def test_unknown_values_are_dropped():
    assert apply_zielgruppen_mapping("Hunde, Katzen", MAPPING, None) == []


def test_vocabulary_words_pass_through_without_mapping():
    assert apply_zielgruppen_mapping(["senioren", "Kinder", "x"], None, None) == [
        "kinder",
        "senioren",
    ]


def test_defaults_apply_only_when_nothing_matched():
    assert apply_zielgruppen_mapping(None, MAPPING, ["jugendliche"]) == ["jugendliche"]
    assert apply_zielgruppen_mapping("Senioren", MAPPING, ["jugendliche"]) == [
        "senioren"
    ]


def test_absent_means_empty():
    assert apply_zielgruppen_mapping(None, None, None) == []


def test_config_rejects_unknown_target_bad_regex_and_bad_default():
    with pytest.raises(ValueError, match="unknown zielgruppe"):
        validate_zielgruppen_config({"x": ["alle"]}, None)
    with pytest.raises(ValueError, match="invalid pattern"):
        validate_zielgruppen_config({"(": "kinder"}, None)
    with pytest.raises(ValueError, match="defaults.zielgruppen"):
        validate_zielgruppen_config(None, ["alle"])
    validate_zielgruppen_config(MAPPING, ["kinder"])


def test_schema_vocabulary_matches_code():
    for name in ("aktivitaet.json", "ressource.json"):
        schema = json.loads((SCHEMAS_DIR / name).read_text(encoding="utf-8"))
        prop = schema["properties"]["zielgruppen"]
        assert tuple(prop["items"]["enum"]) == ZIELGRUPPEN
        assert prop["uniqueItems"] is True
        assert "zielgruppen" not in schema["required"]


def _ressource():
    return {
        "id": "re_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "ressourcenart": "raeume",
        "zugang": "mietbar",
        "kategorien": [],
    }


def test_entity_validation_of_zielgruppen():
    doc = _ressource()
    assert validate_entity(doc, "ressource", set()) == []
    doc["zielgruppen"] = ["kinder", "senioren"]
    assert validate_entity(doc, "ressource", set()) == []
    doc["zielgruppen"] = ["alle"]
    assert validate_entity(doc, "ressource", set()) != []
    doc["zielgruppen"] = ["kinder", "kinder"]
    assert validate_entity(doc, "ressource", set()) != []


def _quelle(**extra):
    return {
        "id": "q",
        "name": "Q",
        "organisation": {"name": "O"},
        "adapter": "rest",
        "url": "https://example.org",
        "frequenz": "taeglich",
        "entitaet": "ressource",
        "external_id": "id",
        "mapping": {"titel": "titel"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        **extra,
    }


def test_quelle_schema_checks_mapping_targets():
    assert validate_quelle(_quelle(zielgruppen_mapping={"Kids": "kinder"})) == []
    assert (
        validate_quelle(_quelle(zielgruppen_mapping={"Kids": ["kinder", "familien"]}))
        == []
    )
    assert validate_quelle(_quelle(zielgruppen_mapping={"Kids": "alle"})) != []


def test_nested_lists_from_several_fields_are_read_together():
    # a `list` mapping of tags and title yields a list holding a list
    assert apply_zielgruppen_mapping(
        [["Erwachsene", "Senioren"], "Lernraum für Kinder"],
        {r"\bKinder\b": "kinder", "^Senioren$": "senioren"},
        None,
    ) == ["kinder", "erwachsene", "senioren"]
