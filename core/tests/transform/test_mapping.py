from dataclasses import replace

import pytest

from chreisplus.register.models import Source
from chreisplus.transform.mapping import (
    evaluate_expression,
    get_by_dotted_path,
    map_record,
)


def base_source(*, mapping: dict | None = None) -> Source:
    return Source(
        id="s",
        name="S",
        organisation={"id": "og_s", "name": "S"},
        adapter="rss",
        url="https://example.org/feed",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping=mapping or {"titel": "summary"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )


def test_dotted_path():
    assert get_by_dotted_path({"location": {"address": "A"}}, "location.address") == "A"
    assert get_by_dotted_path({}, "uid") is None


def test_get_by_dotted_path_indexes_lists():
    record = {"attachments": [{"url": "a.jpg"}, {"url": "b.jpg"}]}
    assert get_by_dotted_path(record, "attachments.1.url") == "b.jpg"
    assert get_by_dotted_path(record, "attachments.2.url") is None
    assert get_by_dotted_path({"attachments": []}, "attachments.0.url") is None


def test_map_record_applies_mapping():
    source = base_source()
    out = map_record({"summary": "X", "uid": "1"}, source)
    assert out["titel"] == "X"
    assert out["source"] == "s"
    assert out["lizenz"] == "cc0"


def test_plain_string_mapping_preserves_empty_value_and_default_behavior():
    source = replace(base_source(), defaults={"titel": "Fallback"})

    out = map_record({"summary": ""}, source)

    assert out["titel"] == ""


def test_builds_nested_objects_and_compacts_lists():
    raw = {
        "properties": {
            "www": "https://example.org",
            "tel": "+41 44 111 22 33",
            "tel2": "",
            "eignung": "0 - 5 Jahre",
        }
    }
    mapping = {
        "kontakt": {
            "object": {
                "website": "properties.www",
                "telefonnummern": {
                    "list": ["properties.tel", "properties.tel2"],
                },
            },
        },
        "merkmale": {
            "list": [
                {
                    "when": "properties.eignung",
                    "object": {
                        "gruppe": {"const": "zielgruppe"},
                        "bezeichnung": {
                            "object": {"de": {"const": "Altersgruppe"}},
                        },
                        "werte": {"list": ["properties.eignung"]},
                    },
                }
            ],
        },
    }

    out = map_record(raw, replace(base_source(), mapping=mapping))

    assert out["kontakt"] == {
        "website": "https://example.org",
        "telefonnummern": ["+41 44 111 22 33"],
    }
    assert out["merkmale"][0]["gruppe"] == "zielgruppe"


def test_html_text_replaces_breaks_and_removes_tags():
    expression = {
        "path": "properties.note",
        "transform": "html_text",
    }

    assert (
        evaluate_expression(
            {"properties": {"note": "Erste Zeile<BR>Zweite <b>Zeile</b>"}},
            expression,
        )
        == "Erste Zeile\nZweite Zeile"
    )


def test_html_text_preserves_paragraph_boundaries():
    expression = {"path": "properties.note", "transform": "html_text"}

    assert (
        evaluate_expression(
            {
                "properties": {
                    "note": "<p>Erster <b>Absatz</b></p><p>Zweiter Absatz</p>"
                }
            },
            expression,
        )
        == "Erster Absatz\nZweiter Absatz"
    )


def test_strip_empty_parens_removes_empty_parentheses():
    expression = {"path": "title", "transform": "strip_empty_parens"}

    assert evaluate_expression({"title": "Open Mic ()"}, expression) == "Open Mic"


def test_strip_empty_parens_leaves_title_without_parens_unchanged():
    expression = {"path": "title", "transform": "strip_empty_parens"}

    assert evaluate_expression({"title": "Open Mic"}, expression) == "Open Mic"


def test_html_text_preserves_list_item_boundaries():
    expression = {"path": "properties.note", "transform": "html_text"}

    assert (
        evaluate_expression(
            {
                "properties": {
                    "note": "<ul><li>Erster Eintrag</li><li>Zweiter <b>Eintrag</b></li></ul>"
                }
            },
            expression,
        )
        == "Erster Eintrag\nZweiter Eintrag"
    )


def test_list_expression_deduplicates_primitive_values_in_order():
    expression = {
        "list": [
            {"const": "+41 44 111 22 33"},
            {"const": "+41 44 222 33 44"},
            {"const": "+41 44 111 22 33"},
        ]
    }

    assert evaluate_expression({}, expression) == [
        "+41 44 111 22 33",
        "+41 44 222 33 44",
    ]


def test_list_expression_deduplicates_nested_objects():
    expression = {
        "list": [
            {"object": {"de": {"const": "Spielplatz"}}},
            {"object": {"de": {"const": "Spielplatz"}}},
        ]
    }

    assert evaluate_expression({}, expression) == [{"de": "Spielplatz"}]


def test_when_path_list_keeps_expression_if_any_value_is_usable():
    expression = {
        "when": ["properties.montag", "properties.dienstag"],
        "object": {
            "bezeichnung": {"object": {"de": {"const": "Gebäude"}}},
            "wochentage": {
                "object": {
                    "montag": "properties.montag",
                    "dienstag": "properties.dienstag",
                },
            },
        },
    }
    raw = {"properties": {"montag": "n.a.", "dienstag": "09:00–17:00"}}

    assert evaluate_expression(raw, expression)["wochentage"] == {
        "dienstag": "09:00–17:00",
    }


def test_when_string_drops_expression_for_exact_null_marker_only():
    expression = {
        "when": "properties.note",
        "object": {"value": "properties.note"},
    }

    assert evaluate_expression({"properties": {"note": " NULL "}}, expression) is None
    assert evaluate_expression(
        {"properties": {"note": "null value"}},
        expression,
    ) == {"value": "null value"}


@pytest.mark.parametrize(
    "expression",
    [
        {},
        {"unknown": "value"},
        {"const": "x", "path": "properties.x"},
        {"path": "properties.x", "when": "properties.enabled"},
        {"list": [], "object": {}},
        {"object": {}, "unexpected": True},
    ],
)
def test_rejects_unknown_or_conflicting_expression_keys(expression):
    with pytest.raises(ValueError, match="invalid mapping expression keys"):
        evaluate_expression({}, expression)


def test_rejects_unknown_transform():
    with pytest.raises(ValueError, match="unknown mapping transform"):
        evaluate_expression(
            {"properties": {"note": "x"}},
            {"path": "properties.note", "transform": "template"},
        )


def test_rejects_non_string_transform():
    with pytest.raises(ValueError, match="transform must be a name"):
        evaluate_expression(
            {"properties": {"note": "x"}},
            {"path": "properties.note", "transform": None},
        )


def test_get_by_dotted_path_picks_the_list_item_by_value():
    record = {
        "elements": [
            {"class_type": 9, "name": "Bettina Balli"},
            {"class_type": 1, "name": "Saal"},
            {"class_type": 1, "name": "Café"},
        ]
    }
    assert get_by_dotted_path(record, "elements[class_type=1].name") == "Saal"
    assert get_by_dotted_path(record, "elements[class_type=10].name") is None
    assert get_by_dotted_path({}, "elements[class_type=1].name") is None


def test_mapping_reads_the_source_organisation():
    source = replace(
        base_source(
            mapping={
                "titel": "summary",
                "adresse": {
                    "join": [{"const": "Haus"}, "_organisation.adresse"],
                    "separator": ", ",
                },
            }
        ),
        organisation={"name": "S", "adresse": "Weg 1, 8000 Zürich"},
    )

    out = map_record({"summary": "T"}, source)

    assert out["adresse"] == "Haus, Weg 1, 8000 Zürich"


def test_get_by_dotted_path_reads_every_list_item():
    record = {
        "categories": [{"name": "Kurs"}, {"slug": "x"}, {"name": "Exkursion"}],
        "tags": ["a", "b"],
    }
    assert get_by_dotted_path(record, "categories[].name") == ["Kurs", "Exkursion"]
    assert get_by_dotted_path(record, "tags[]") == ["a", "b"]
    assert get_by_dotted_path({"categories": []}, "categories[].name") == []
    assert get_by_dotted_path({}, "categories[].name") is None
    assert get_by_dotted_path({"categories": "Kurs"}, "categories[].name") is None
