from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_mitwirken_quelle_load():
    source = load_quelle_file(INSTANCE / "quellen" / "stadt-zuerich-mitwirken.yml")
    assert source.id == "stadt-zuerich-mitwirken"
    assert source.adapter == "graphql"
    assert source.entitaet == "aktivitaet"
    assert source.url == "https://mitwirken.stadt-zuerich.ch/meetings"
    assert source.graphql_url == "https://mitwirken.stadt-zuerich.ch/api"
    assert source.public_url == "https://mitwirken.stadt-zuerich.ch/meetings"
    assert source.frequenz == "taeglich"
    assert source.external_id_path == "id"
    assert source.lizenz == "cc-by-sa"
    assert source.bildrechte == "keine"
    assert source.aktiv is True
    assert source.organisation["name"] == "Stadt Zürich"
    assert source.organisation["website"] == "https://mitwirken.stadt-zuerich.ch"
    assert source.records_path == ("participatoryProcesses.components.meetings.nodes")
    assert source.query is not None
    assert 'translation(locale: "de")' in source.query
    assert "pageInfo" in source.query
    assert "hasNextPage" in source.query
    assert "meetings(first: 100)" in source.query
    assert source.mapping["titel"] == "title.translation"
    assert source.mapping["start"] == "startTime"
    assert source.mapping["ende"] == "endTime"
    assert source.mapping["weblokalisierung"] == "url"
    assert source.mapping["adresse"] == "address"
    assert source.mapping["lat"] == "coordinates.latitude"
    assert source.mapping["lon"] == "coordinates.longitude"
    assert source.mapping["beschreibung"] == {
        "path": "description.translation",
        "transform": "html_text",
    }
    assert source.defaults == {"kategorien": ["machen"]}
    assert source.kategorien_mapping is None
    assert source.geo is not None
    assert source.geo.required is False
    assert source.geo.bounds.min_lat == 47.30
    assert source.geo.bounds.max_lat == 47.45
    assert source.geo.bounds.min_lon == 8.44
    assert source.geo.bounds.max_lon == 8.63
