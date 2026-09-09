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
