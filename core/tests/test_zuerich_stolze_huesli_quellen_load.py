from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_stolze_huesli_quelle_loads():
    source = load_quelle_file(INSTANCE / "quellen" / "stolze-huesli.yml")

    assert source.id == "stolze-huesli"
    assert source.adapter == "ics"
    assert source.entitaet == "aktivitaet"
    assert source.aktiv is True
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "uid"
    assert source.url == "https://stolze-huesli.ch/events/?ical=1"
    assert source.organisation["name"] == "Stolze Hüsli"
    assert source.organisation["adresse"] == "Ottikerstrasse 51, 8006 Zürich"
    assert source.mapping == {
        "titel": "summary",
        "beschreibung": "description",
        "start": "dtstart",
        "ende": "dtend",
        "weblokalisierung": "url",
        "adresse": "location",
    }
    assert source.lizenz == "urheberrecht-vorbehalten"
