from chreisplus.transform.normalize import normalize


def test_normalize_wraps_titel():
    out = normalize({"titel": "Hallo", "beschreibung": ""})
    assert out["titel"] == {"de": "Hallo"}
    assert out["beschreibung"] is None


def test_normalize_recursively_prunes_exact_null_markers():
    out = normalize(
        {
            "kontakt": {
                "website": "  NULL ",
                "email": "ort@example.org",
                "telefonnummern": ["+41 44 111 22 33", ";null", None],
            },
            "oeffnungszeiten": [
                {
                    "bezeichnung": {"de": "Gebäude"},
                    "wochentage": {
                        "montag": "n.a.",
                        "dienstag": "09:00–17:00",
                    },
                },
                {"bezeichnung": "null;", "wochentage": {}},
            ],
            "merkmale": ["null;null;", {"werte": ["Schaukel"]}],
        }
    )

    assert out == {
        "kontakt": {
            "email": "ort@example.org",
            "telefonnummern": ["+41 44 111 22 33"],
        },
        "oeffnungszeiten": [
            {
                "bezeichnung": {"de": "Gebäude"},
                "wochentage": {"dienstag": "09:00–17:00"},
            }
        ],
        "merkmale": [{"werte": ["Schaukel"]}],
    }


def test_normalize_prunes_observed_underscore_and_doubled_null_spellings():
    out = normalize(
        {
            "merkmale": [
                {"werte": ["_NULL", " null;null ", "NULL;NULL", "Kiosk"]},
                {"werte": ["_null"]},
            ],
            "beschreibung": "_NULL",
        }
    )

    assert out == {"merkmale": [{"werte": ["Kiosk"]}], "beschreibung": None}


def test_normalize_keeps_values_that_only_contain_a_null_spelling():
    out = normalize({"merkmale": [{"werte": ["Kiosk_NULL", "NULL;NULL;NULL"]}]})

    assert out == {"merkmale": [{"werte": ["Kiosk_NULL", "NULL;NULL;NULL"]}]}


def test_normalize_preserves_top_level_null_keys():
    assert normalize({"adresse": "", "lat": None}) == {
        "adresse": None,
        "lat": None,
    }


def test_normalize_cleans_adresse_for_display():
    assert normalize(
        {
            "adresse": "Schmiede Wiedikon, Glühweinhüttli, Schmiede Wiedikon, "
            "8003 Zürich, Schweiz"
        }
    ) == {"adresse": "Schmiede Wiedikon, Glühweinhüttli, 8003 Zürich, Schweiz"}
    assert normalize({"adresse": "Ort: Röschibachplatz"}) == {
        "adresse": "Röschibachplatz"
    }
    assert normalize(
        {"adresse": "Spielbaracke Kanzleiareal\nLangstrasse 34\n8004 Zürich"}
    ) == {"adresse": "Spielbaracke Kanzleiareal, Langstrasse 34, 8004 Zürich"}
    assert normalize({"adresse": "Kanzleistrasse  56, 8004 Zürich"}) == {
        "adresse": "Kanzleistrasse 56, 8004 Zürich"
    }


def test_normalize_keeps_house_number_range_and_several_labels():
    assert normalize({"adresse": "Leonhardstrasse 16-18, 8001 Zürich"}) == {
        "adresse": "Leonhardstrasse 16-18, 8001 Zürich"
    }
    assert normalize({"adresse": "Start: GZ Hottingen, Ende: Klus Park"}) == {
        "adresse": "Start: GZ Hottingen, Ende: Klus Park"
    }


def test_normalize_adresse_of_only_separators_is_null():
    assert normalize({"adresse": " ,\n, "}) == {"adresse": None}
