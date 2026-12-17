from pathlib import Path

from chreisplus.register.loader import load_quelle_file
from chreisplus.register.models import HttpImagesMediaConfig

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_veranstaltungen_quelle_load():
    source = load_quelle_file(
        INSTANCE / "quellen" / "stadt-zuerich-veranstaltungen.yml"
    )
    assert source.id == "stadt-zuerich-veranstaltungen"
    assert source.adapter == "rest"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://www.stadt-zuerich.ch/stzh/search"
    assert source.public_url == (
        "https://www.stadt-zuerich.ch/de/aktuell/veranstaltungen.html"
    )
    assert source.frequenz == "taeglich"
    assert source.adapter_timeout_s is None
    assert source.external_id_path == "path"
    assert source.records_path == "results"
    assert source.zeitraum is not None
    assert source.zeitraum["bis"] == "P3M"
    assert source.zeitraum["von"] == "heute"
    assert len(source.variants) == 22
    assert source.variants[0] == {"params": {}, "inject": {}}
    assert source.variants[1]["inject"]["rubrik"] == "Ausstellung"
    drop = [variant for variant in source.variants if variant.get("drop")]
    exempt = [variant for variant in source.variants if variant.get("exempt")]
    assert drop == [
        {
            "params": {"q_target_groups": "events:audience/fachpersonen"},
            "inject": {},
            "drop": True,
        }
    ]
    assert [variant["params"]["q_target_groups"] for variant in exempt] == [
        "events:audience/erwachsene",
        "events:audience/familien",
        "events:audience/jugendliche",
        "events:audience/kinder",
        "events:audience/aeltere",
    ]
    # the target groups also name the audience of the events they return
    assert [variant["inject"] for variant in exempt] == [
        {"zielgruppe": "Erwachsene"},
        {"zielgruppe": "Familien"},
        {"zielgruppe": "Jugendliche"},
        {"zielgruppe": "Kinder"},
        {"zielgruppe": "Ältere"},
    ]
    assert source.mapping["zielgruppen"] == {"list": ["zielgruppe", "heading"]}
    assert source.zielgruppen_mapping["^Ältere$"] == "senioren"
    assert source.merge is not None
    assert source.merge["key"] == "href"
    assert source.mapping["titel"] == "heading"
    assert source.mapping["beschreibung"] == "description"
    assert source.mapping["weblokalisierung"] == "href"
    assert source.mapping["adresse"] == "eventLocation"
    assert source.mapping["kategorien"] == "rubrik"
    assert source.kategorien_mapping["Kulinarik"] == ["essen"]
    assert source.kategorien_mapping["Sport"] == ["spielen"]
    assert source.kategorien_mapping["Kunst"] == ["machen"]
    assert source.defaults == {"kategorien": ["treffen"]}
    assert isinstance(source.media, HttpImagesMediaConfig)
    assert source.media.url_path == "image"
    assert source.geo is not None
    assert source.geo.required is False
    assert source.lizenz == "urheberrecht-vorbehalten"
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.aktiv is True
    assert source.organisation["name"] == "Stadt Zürich"
