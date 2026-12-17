from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"

LIVE_ICS_URL = (
    "https://mitwirken.stadt-zuerich.ch/meetings/calendar.ics?filter[with_any_date]=all"
)


def test_mitwirken_quelle_load():
    source = load_quelle_file(INSTANCE / "quellen" / "stadt-zuerich-mitwirken.yml")
    assert source.id == "stadt-zuerich-mitwirken"
    assert source.adapter == "ics"
    assert source.entitaet == "aktivitaet"
    assert source.url == LIVE_ICS_URL
    assert source.public_url == "https://mitwirken.stadt-zuerich.ch/meetings"
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "id"
    assert source.lizenz == "cc-by-sa"
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.aktiv is True
    assert source.organisation["name"] == "Stadt Zürich"
    assert source.organisation["website"] == "https://mitwirken.stadt-zuerich.ch"
    assert source.query is None
    assert source.records_path is None
    assert source.mapping["titel"] == "summary"
    assert source.mapping["start"] == "dtstart"
    assert source.mapping["ende"] == "dtend"
    assert source.mapping["weblokalisierung"] == "url"
    assert source.mapping["adresse"] == "location"
    assert source.mapping["lat"] == "lat"
    assert source.mapping["lon"] == "lon"
    assert source.mapping["beschreibung"] == "description"
    assert source.defaults == {"kategorien": ["machen"]}
    assert source.kategorien_mapping is None
    assert source.geo is not None
    assert source.geo.required is False
    assert source.geo.bounds.min_lat == 47.30
    assert source.geo.bounds.max_lat == 47.45
    assert source.geo.bounds.min_lon == 8.44
    assert source.geo.bounds.max_lon == 8.63
