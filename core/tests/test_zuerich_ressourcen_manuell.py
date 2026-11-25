from pathlib import Path

import yaml

from chreisplus.adapters.registry import fetch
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
    assert len(by_slug) == 37
    assert by_slug["caritas-zuerich"]["ressourcenart"] == "unterstuetzung"
    assert by_slug["caritas-zuerich"]["weblokalisierung"] == (
        "https://caritas-regio.ch/angebote/guenstiger-leben/kulturlegi"
    )
    assert by_slug["cevi-haeuser"]["weblokalisierung"] == (
        "https://www.cevizuerich.ch/ueber_uns/ferienhaeuser_und_raeume"
    )
    assert by_slug["erloeser"]["ressourcenart"] == "raeume"
    assert by_slug["erloeser-fonds"]["ressourcenart"] == "finanzierung"
    assert by_slug["caritas-zuerich"]["kategorien"] == ["lernen"]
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
    assert "material" not in {doc["ressourcenart"] for doc in docs}
