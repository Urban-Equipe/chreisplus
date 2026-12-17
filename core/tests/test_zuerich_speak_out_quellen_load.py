from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.store.identity import assign_id_and_slug
from chreisplus.transform.mapping import map_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_speak_out_quelle_load():
    treffpunkt = load_quelle_file(INSTANCE / "quellen" / "speak-out-treffpunkt.yml")

    assert treffpunkt.adapter == "manuell"
    assert treffpunkt.entitaet == "treffpunkt"
    assert treffpunkt.records[0]["id"] == "speak-out"
    assert treffpunkt.mapping["slug"] == {"const": "speak-out"}
    assert treffpunkt.geo is not None
    assert treffpunkt.geo.required is True
    assert treffpunkt.bildrechte == "urheberrecht-vorbehalten"
    assert treffpunkt.media is None


def test_speak_out_manuell_fetch():
    source = load_quelle_file(INSTANCE / "quellen" / "speak-out-treffpunkt.yml")
    rows = fetch(source, FIXTURES)
    assert rows == [
        {
            "id": "speak-out",
            "titel": "Gassenküche Speak-Out",
            "adresse": "Häringstrasse 3, 8001 Zürich",
            "website": "https://www.speakout-zueri.ch/",
            "email": "mail@speakout-zueri.ch",
            "beschreibung": (
                "Gassenküche im Niederdorf. Kostenlose warme Mahlzeit, "
                "Tee und Gesellschaft. Offen für alle."
            ),
        }
    ]


def test_speak_out_maps_stable_id_hours_and_kontakt():
    source = load_quelle_file(INSTANCE / "quellen" / "speak-out-treffpunkt.yml")
    mapped = map_record(fetch(source, FIXTURES)[0], source)
    entity_id, slug = assign_id_and_slug(
        "treffpunkt",
        mapped["titel"],
        f"{source.id}:{mapped.get('id', 'speak-out')}",
        mapped.get("slug"),
    )
    assert slug == "speak-out"
    assert entity_id == "tp_speak-out"
    assert mapped["kontakt"]["email"] == "mail@speakout-zueri.ch"
    assert mapped["kontakt"]["website"] == "https://www.speakout-zueri.ch/"
    hours = {
        item["bezeichnung"]["de"]: item["wochentage"]
        for item in mapped["oeffnungszeiten"]
    }
    assert hours["Oktober bis Mai"]["mittwoch"] == "18:30–21:30"
    assert "mittwoch" not in hours["Juni bis September"]
    assert hours["Juni bis September"]["montag"] == "18:30–21:30"
