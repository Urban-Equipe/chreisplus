"""Generic mapping grammar: transform chains, coalesce, join and lookup.

These expressions carry no source vocabulary. Every case below is phrased with
neutral field names so the grammar stays reusable for other instances.
"""

import pytest

from chreisplus.transform.mapping import evaluate_expression

RAW = {
    "properties": {
        "name": "LandiwieseLandiwiese",
        "note": "Cafe_Kiosk<BR>Bancomat;NULL",
        "features": "Restaurant_Raumvermietung;NULL",
        "empty_segments": "NULL;NULL;NULL",
        "sentinel": "_NULL",
        "street": "Turnerstrasse",
        "postcode": "8006",
        "city": "Zürich",
        "flag": "-1",
        "off": "0",
    }
}


# --- transform chains -------------------------------------------------------


def test_transform_accepts_an_ordered_list_and_applies_it_sequentially():
    expression = {
        "path": "properties.note",
        "transform": ["html_text", "drop_null_segments"],
    }

    assert evaluate_expression(RAW, expression) == "Cafe_Kiosk\nBancomat"


def test_transform_list_order_is_significant():
    raw = {"properties": {"value": "<p>NULL</p>;Kiosk"}}

    # Markup first: the cleanup then sees a bare sentinel segment and drops it.
    assert (
        evaluate_expression(
            raw,
            {
                "path": "properties.value",
                "transform": ["html_text", "drop_null_segments"],
            },
        )
        == "Kiosk"
    )
    # Reversed: the sentinel is still wrapped in markup, so it survives.
    assert (
        evaluate_expression(
            raw,
            {
                "path": "properties.value",
                "transform": ["drop_null_segments", "html_text"],
            },
        )
        == "NULL\n;Kiosk"
    )


def test_single_transform_name_still_works():
    assert (
        evaluate_expression(RAW, {"path": "properties.name"}) == "LandiwieseLandiwiese"
    )
    assert (
        evaluate_expression(
            RAW, {"path": "properties.name", "transform": "collapse_doubled_text"}
        )
        == "Landiwiese"
    )


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("LandiwieseLandiwiese", "Landiwiese"),
        ("Koch-ParkKoch-Park", "Koch-Park"),
        (
            "Weststrasse / WerdstrasseWeststrasse / Werdstrasse",
            "Weststrasse / Werdstrasse",
        ),
        # A whitespace-separated repetition only collapses when the repeated
        # unit itself contains whitespace, so genuine reduplications survive.
        (
            "Quartierpark Schütze (A) Quartierpark Schütze (A)",
            "Quartierpark Schütze (A)",
        ),
        ("Tam Tam", "Tam Tam"),
        ("Baba", "Baba"),
        ("Spielplatz Erismannhof", "Spielplatz Erismannhof"),
        ("", ""),
        ("   ", "   "),
    ],
)
def test_collapse_doubled_text_only_folds_exact_repetitions(value, expected):
    raw = {"properties": {"name": value}}
    expression = {"path": "properties.name", "transform": "collapse_doubled_text"}

    assert evaluate_expression(raw, expression) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("Restaurant_Raumvermietung;NULL", "Restaurant_Raumvermietung"),
        ("NULL;Restaurant", "Restaurant"),
        ("NULL;NULL;NULL", ""),
        ("Restaurant;Kiosk", "Restaurant;Kiosk"),
        ("Restaurant; Kiosk", "Restaurant; Kiosk"),
        ("Ohne Semikolon", "Ohne Semikolon"),
    ],
)
def test_drop_null_segments_keeps_every_real_segment(value, expected):
    raw = {"properties": {"value": value}}
    expression = {"path": "properties.value", "transform": "drop_null_segments"}

    assert evaluate_expression(raw, expression) == expected


def test_transform_chain_rejects_an_unknown_name_before_touching_the_value():
    with pytest.raises(ValueError, match="unknown mapping transform"):
        evaluate_expression(
            {"properties": {}},
            {"path": "properties.missing", "transform": ["html_text", "template"]},
        )


@pytest.mark.parametrize(
    "transform",
    [None, [], ["html_text", 3], 7, {"name": "html_text"}],
)
def test_transform_rejects_shapes_that_are_not_a_name_or_name_list(transform):
    with pytest.raises(ValueError, match="transform must be"):
        evaluate_expression(RAW, {"path": "properties.note", "transform": transform})


# --- coalesce ---------------------------------------------------------------


def test_coalesce_returns_the_first_usable_expression():
    expression = {
        "coalesce": [
            "properties.missing",
            "properties.sentinel",
            "properties.street",
            "properties.city",
        ]
    }

    assert evaluate_expression(RAW, expression) == "Turnerstrasse"


def test_coalesce_returns_none_when_no_branch_is_usable():
    expression = {"coalesce": ["properties.missing", "properties.sentinel"]}

    assert evaluate_expression(RAW, expression) is None


def test_coalesce_is_recursive():
    expression = {
        "coalesce": [
            {"path": "properties.missing"},
            {"join": ["properties.postcode", "properties.city"], "separator": " "},
        ]
    }

    assert evaluate_expression(RAW, expression) == "8006 Zürich"


# --- join -------------------------------------------------------------------


def test_join_concatenates_usable_scalars_with_the_configured_separator():
    expression = {
        "join": ["properties.street", "properties.missing", "properties.postcode"],
        "separator": ", ",
    }

    assert evaluate_expression(RAW, expression) == "Turnerstrasse, 8006"


def test_join_returns_none_when_nothing_is_usable():
    expression = {
        "join": ["properties.missing", "properties.sentinel"],
        "separator": ", ",
    }

    assert evaluate_expression(RAW, expression) is None


def test_join_is_recursive_and_nestable():
    expression = {
        "join": [
            {"coalesce": ["properties.missing", "properties.street"]},
            {"join": ["properties.postcode", "properties.city"], "separator": " "},
        ],
        "separator": ", ",
    }

    assert evaluate_expression(RAW, expression) == "Turnerstrasse, 8006 Zürich"


def test_join_rejects_non_scalar_values():
    expression = {
        "join": [{"object": {"de": {"const": "x"}}}],
        "separator": ", ",
    }

    with pytest.raises(ValueError, match="join values must be scalars"):
        evaluate_expression(RAW, expression)


# --- lookup -----------------------------------------------------------------


def test_lookup_translates_a_configured_code():
    expression = {
        "lookup": "properties.flag",
        "values": {"-1": "Vorhanden", "0": None},
    }

    assert evaluate_expression(RAW, expression) == "Vorhanden"


def test_lookup_maps_a_configured_code_to_null():
    expression = {
        "lookup": "properties.off",
        "values": {"-1": "Vorhanden", "0": None},
    }

    assert evaluate_expression(RAW, expression) is None


def test_lookup_passes_unknown_codes_through_unchanged_without_a_default():
    expression = {"lookup": "properties.street", "values": {"-1": "Vorhanden"}}

    assert evaluate_expression(RAW, expression) == "Turnerstrasse"


def test_lookup_uses_an_explicit_default_for_unknown_codes():
    expression = {
        "lookup": "properties.street",
        "values": {"-1": "Vorhanden"},
        "default": None,
    }

    assert evaluate_expression(RAW, expression) is None


def test_lookup_ignores_unusable_source_values():
    expression = {
        "lookup": "properties.sentinel",
        "values": {"_NULL": "sollte nicht greifen"},
        "default": "auch nicht",
    }

    assert evaluate_expression(RAW, expression) is None


def test_lookup_is_recursive_on_its_source_expression():
    expression = {
        "lookup": {"path": "properties.name", "transform": "collapse_doubled_text"},
        "values": {"Landiwiese": "Landiwiese (bereinigt)"},
    }

    assert evaluate_expression(RAW, expression) == "Landiwiese (bereinigt)"


def test_lookup_rejects_non_scalar_source_values():
    expression = {
        "lookup": {"object": {"de": {"const": "x"}}},
        "values": {"x": "y"},
    }

    with pytest.raises(ValueError, match="lookup source must be a scalar"):
        evaluate_expression(RAW, expression)


# --- closed grammar ---------------------------------------------------------


@pytest.mark.parametrize(
    "expression",
    [
        {"coalesce": ["properties.street"], "separator": ", "},
        {"join": ["properties.street"]},
        {"separator": ", "},
        {"lookup": "properties.flag"},
        {"values": {"a": "b"}},
        {"lookup": "properties.flag", "values": {"a": "b"}, "unexpected": True},
        {"coalesce": ["properties.street"], "lookup": "properties.flag"},
        {"join": ["properties.street"], "separator": ", ", "when": "properties.flag"},
    ],
)
def test_rejects_unknown_or_conflicting_expression_keys(expression):
    with pytest.raises(ValueError, match="invalid mapping expression keys"):
        evaluate_expression(RAW, expression)


@pytest.mark.parametrize(
    "expression",
    [
        {"coalesce": "properties.street"},
        {"coalesce": []},
        {"join": "properties.street", "separator": ", "},
        {"join": [], "separator": ", "},
        {"join": ["properties.street"], "separator": 3},
        {"lookup": "properties.flag", "values": []},
        # An unquoted YAML code such as ``-1:`` would arrive as an integer key
        # and could never match the stringified source value.
        {"lookup": "properties.flag", "values": {-1: "Vorhanden"}},
    ],
)
def test_rejects_structurally_invalid_expression_bodies(expression):
    with pytest.raises(ValueError):
        evaluate_expression(RAW, expression)


# --- when guards ------------------------------------------------------------


def test_when_accepts_expressions_so_a_guard_can_match_its_own_body():
    cleaned = {"path": "properties.empty_segments", "transform": "drop_null_segments"}
    expression = {
        "when": [cleaned],
        "object": {
            "gruppe": {"const": "ausstattung"},
            "werte": {"list": [cleaned]},
        },
    }

    # The raw value is not an exact null marker, but everything it contains is,
    # so guarding on the raw path alone would emit an object without ``werte``.
    assert evaluate_expression(RAW, expression) is None


def test_when_still_accepts_plain_paths():
    expression = {
        "when": "properties.street",
        "object": {"wert": "properties.street"},
    }

    assert evaluate_expression(RAW, expression) == {"wert": "Turnerstrasse"}


# --- replace ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("NBH Kreis 6", "Nachbarschaftshilfe Kreis 6"),
        ("Förderverein NBH Zürich", "Förderverein Nachbarschaftshilfe Zürich"),
        ("Verein Nachbarschaftshilfe Kreis 5", "Verein Nachbarschaftshilfe Kreis 5"),
        ("NBH NBH", "Nachbarschaftshilfe Nachbarschaftshilfe"),
        ("Platz ohne Kürzel", "Platz ohne Kürzel"),
        ("nbh Kreis 6", "nbh Kreis 6"),
        ("NBH2", "NBH2"),
        ("2NBH", "2NBH"),
        ("XNBH", "XNBH"),
        ("NBHä", "NBHä"),
        ("NBH-Kreis", "Nachbarschaftshilfe-Kreis"),
    ],
)
def test_replace_rewrites_each_bounded_token(value, expected):
    raw = {"properties": {"name": value}}
    expression = {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }

    assert evaluate_expression(raw, expression) == expected


def test_replace_passes_null_and_non_strings_through():
    expression = {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }

    assert evaluate_expression({"properties": {"name": None}}, expression) is None
    assert evaluate_expression({"properties": {}}, expression) is None
    assert evaluate_expression({"properties": {"name": 6}}, expression) == 6


def test_replace_rejects_an_empty_needle_before_reading_the_value():
    with pytest.raises(ValueError, match="replace from must be a non-empty string"):
        evaluate_expression(
            {"properties": {}},
            {"replace": "properties.name", "from": "", "to": "Nachbarschaftshilfe"},
        )


@pytest.mark.parametrize(
    "expression",
    [
        {"replace": "properties.name", "from": "NBH"},
        {"replace": "properties.name", "to": "Nachbarschaftshilfe"},
        {"replace": "properties.name", "from": 3, "to": "Nachbarschaftshilfe"},
        {"replace": "properties.name", "from": "NBH", "to": None},
        {
            "replace": "properties.name",
            "from": "NBH",
            "to": "Nachbarschaftshilfe",
            "path": "properties.name",
        },
    ],
)
def test_replace_rejects_a_broken_expression(expression):
    with pytest.raises(ValueError, match="replace|invalid mapping expression keys"):
        evaluate_expression({"properties": {"name": "NBH"}}, expression)


# --- match ------------------------------------------------------------------


def test_match_yields_the_capturing_group():
    raw = {"properties": {"codes": "a_-1;b_2;c_1"}}
    expression = {"match": "properties.codes", "pattern": r"(?:^|;)b_(-?\d+)"}

    assert evaluate_expression(raw, expression) == "2"


def test_match_yields_the_whole_match_without_a_group():
    raw = {"properties": {"note": "1__https://example.org/entry/7"}}
    expression = {"match": "properties.note", "pattern": r"https://\S+"}

    assert evaluate_expression(raw, expression) == "https://example.org/entry/7"


def test_match_yields_null_without_a_match_or_a_string():
    expression = {"match": "properties.codes", "pattern": r"(?:^|;)b_(-?\d+)"}

    assert evaluate_expression({"properties": {"codes": "a_1"}}, expression) is None
    assert evaluate_expression({"properties": {}}, expression) is None
    assert evaluate_expression({"properties": {"codes": 2}}, expression) is None


def test_match_feeds_a_lookup():
    raw = {"properties": {"codes": "a_-1;b_2"}}
    expression = {
        "lookup": {"match": "properties.codes", "pattern": r"(?:^|;)b_(-?\d+)"},
        "values": {"2": "Teilweise", "-1": None},
    }

    assert evaluate_expression(raw, expression) == "Teilweise"


@pytest.mark.parametrize(
    ("pattern", "message"),
    [
        ("", "match pattern must be a non-empty string"),
        (3, "match pattern must be a non-empty string"),
        ("(unclosed", "match pattern is invalid"),
        ("(a)(b)", "at most one group"),
    ],
)
def test_match_rejects_a_broken_pattern_before_reading_the_value(pattern, message):
    with pytest.raises(ValueError, match=message):
        evaluate_expression(
            {"properties": {}}, {"match": "properties.codes", "pattern": pattern}
        )
