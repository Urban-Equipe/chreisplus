from pathlib import Path

import yaml

from chreisplus.adapters.registry import fetch
from chreisplus.geo.geocode import GeoLookup
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.pipeline import (
    TransformError,
    TransformOutcome,
    transform_record,
)
from chreisplus.transform.validate import validate_entity, validate_quelle

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
QUELLE = INSTANCE / "quellen" / "ressourcen-manuell.yml"
NOW = "2026-11-23T10:00:00+00:00"


def test_manuelle_ressourcen_are_citywide_links():
    raw = yaml.safe_load(QUELLE.read_text(encoding="utf-8"))
    assert validate_quelle(raw) == []
    source = load_quelle_file(QUELLE)
    assert source.geo is None
    assert source.entitaet == "ressource"

    allowed = load_kategorien(INSTANCE)
    docs = []
    for row in fetch(source, INSTANCE):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result
        assert isinstance(result, TransformOutcome)
        errors = validate_entity(result.document, "ressource", allowed)
        assert errors == [], result.document.get("slug")
        assert "lat" not in result.document
        assert "lon" not in result.document
        assert result.document["weblokalisierung"].startswith("https://")
        docs.append(result.document)

    by_slug = {doc["slug"]: doc for doc in docs}
    assert len(by_slug) == 51
    assert by_slug["caritas-zuerich"]["ressourcenart"] == "unterstuetzung"
    assert by_slug["caritas-zuerich"]["weblokalisierung"] == (
        "https://caritas-regio.ch/angebote/guenstiger-leben/kulturlegi"
    )
    assert by_slug["cevi-haeuser"]["weblokalisierung"] == (
        "https://www.cevizuerich.ch/ueber_uns/ferienhaeuser_und_raeume"
    )
    assert by_slug["erloeser"]["ressourcenart"] == "raeume"
    assert by_slug["alterswohnen"]["zielgruppen"] == ["senioren"]
    assert by_slug["home-60"]["zielgruppen"] == ["senioren"]
    assert by_slug["einfach-besser"]["zielgruppen"] == ["erwachsene"]
    assert "zielgruppen" not in by_slug["caritas-zuerich"]
    assert by_slug["erloeser-fonds"]["ressourcenart"] == "finanzierung"
    assert by_slug["caritas-zuerich"]["kategorien"] == []
    assert by_slug["heilsarmee-zuerich"]["ressourcenart"] == "unterstuetzung"
    assert by_slug["kulturbuero"]["ressourcenart"] == "wissen"
    assert by_slug["staedtische-unterstuetzung"]["ressourcenart"] == "finanzierung"
    assert by_slug["ggkz"]["ressourcenart"] == "finanzierung"
    assert by_slug["karl-der-grosse"]["ressourcenart"] == "raeume"
    assert by_slug["karl-der-grosse"]["zugang"] == "mietbar"
    assert by_slug["karl-der-grosse"]["kategorien"] == [
        "essen",
        "machen",
        "lernen",
        "spielen",
        "treffen",
    ]
    assert by_slug["dynamo"]["ressourcenart"] == "raeume"
    assert by_slug["offcut-zuerich"]["ressourcenart"] == "material"
    assert by_slug["salza"]["ressourcenart"] == "material"
    assert by_slug["flex-zollhaus"]["zugang"] == "mietbar"
    assert by_slug["openki"]["ressourcenart"] == "unterstuetzung"
    assert by_slug["openki"]["weblokalisierung"] == "https://openki.net"
    assert all("adresse" not in doc for doc in docs)


class _FakeGeocoder:
    def geocode(self, address: str) -> GeoLookup:
        assert address == "Zollstrasse 121, 8005 Zürich"
        return GeoLookup(kind="hit", lat=47.386, lon=8.52, message="")


def test_ressource_with_address_is_placed_without_keeping_address():
    source = load_quelle_file(QUELLE)
    row = next(r for r in fetch(source, INSTANCE) if r["id"] == "flex-zollhaus")
    result = transform_record(
        row, source, INSTANCE, now_iso=NOW, geocoder=_FakeGeocoder()
    )
    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] == 47.386
    assert result.document["lon"] == 8.52
    assert "adresse" not in result.document
    allowed = load_kategorien(INSTANCE)
    assert validate_entity(result.document, "ressource", allowed) == []
