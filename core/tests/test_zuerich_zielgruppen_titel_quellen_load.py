"""Sources that state the audience only in the title: the title's words map."""

from pathlib import Path

import pytest

from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.mapping import evaluate_expression
from chreisplus.transform.zielgruppen_map import apply_zielgruppen_mapping

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def _zielgruppen(quelle: str, title: str) -> list[str]:
    source = load_quelle_file(INSTANCE / "quellen" / f"{quelle}.yml")
    field = source.mapping["titel"]
    assert source.mapping["zielgruppen"] == field
    raw = evaluate_expression({field: title}, source.mapping["zielgruppen"])
    return apply_zielgruppen_mapping(
        raw, source.zielgruppen_mapping, (source.defaults or {}).get("zielgruppen")
    )


# titles as the sources list them
@pytest.mark.parametrize(
    ("quelle", "title", "zielgruppen"),
    [
        ("altstadthaus", "Familien-Sonntag mit Kinderflohmi", ["familien"]),
        ("altstadthaus", "Buch-Tausch", []),
        ("gz-zh", "Spielraum für Kinder bis 7 J., GZ Loogarten", ["kinder"]),
        ("gz-zh", "Eltern-Kind-Treff, GZ Seebach", ["familien"]),
        ("gz-zh", "Treff 60+, GZ Oerlikon", ["senioren"]),
        ("gz-zh", "offenes Töpfern für Jugendliche, GZ Wollishofen", ["jugendliche"]),
        ("gz-zh", "Pilates, GZ Buchegg", []),
        ("kath-hoengg", "Turnen 60+", ["senioren"]),
        ("lokal-fluntern", "Smartphone Rat & Tat für Senior:innen", ["senioren"]),
        ("qv-affoltern", "Senioren-Adventskonzert", ["senioren"]),
        ("qv-affoltern", "Chlausnachmittag Familiengartenverein", []),
        ("qv-seebach", "Familie-Uszit", ["familien"]),
        ("qv-zuerich1", "Familien-Sonntag mit Kinderflohmi", ["familien"]),
        ("qv4", "Lernraum für Kinder", ["kinder"]),
        ("qv4", "Stammtisch 60+", ["senioren"]),
        ("qv4", "Eltern-Kind-Singen 2026/2027", ["familien"]),
        ("stadt-zuerich-mitwirken", "Workshop für Senior*innen", ["senioren"]),
        (
            "stadt-zuerich-mitwirken",
            "Kinder- und Jugendversammlung",
            ["kinder", "jugendliche"],
        ),
        ("tram-museum", "TMZ Jugend: VBZ Leitstelle", ["jugendliche"]),
        ("tram-museum", "Blues-Tram zum Triemliplatz", []),
    ],
)
def test_title_words_give_the_audience(quelle, title, zielgruppen):
    assert _zielgruppen(quelle, title) == zielgruppen
