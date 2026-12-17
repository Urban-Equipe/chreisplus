from chreisplus.transform.kategorien_map import apply_kategorien_mapping


def test_multi_sparten_union():
    mapping = {
        "Bewegung/Tanz": ["machen"],
        "Sprachen/Literatur": ["lernen"],
    }
    assert apply_kategorien_mapping(
        "Bewegung/Tanz, Sprachen/Literatur", mapping, ["treffen"]
    ) == ["machen", "lernen"]


def test_unknown_falls_back_to_defaults():
    assert apply_kategorien_mapping(
        "Unbekannt", {"Spiel": ["spielen"]}, ["treffen"]
    ) == ["treffen"]


def test_nested_lists_from_several_fields_are_read_together():
    mapping = {"Kurs": ["lernen"], "Konzert": ["machen"]}
    assert apply_kategorien_mapping(
        [["Kurs"], "Konzert, Theater"], mapping, ["treffen"]
    ) == ["lernen", "machen"]
