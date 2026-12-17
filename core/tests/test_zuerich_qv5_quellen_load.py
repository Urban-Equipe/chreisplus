from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-17T12:00:00+01:00"


def test_qv5_reads_audience_and_category_from_the_calendar_categories():
    source = load_quelle_file(INSTANCE / "quellen" / "qv5.yml")
    assert source.mapping["kategorien"] == "categories"
    assert source.mapping["zielgruppen"] == {"list": ["categories", "summary"]}

    docs = {}
    for row in fetch(replace(source, url="file:qv5-kategorien.ics"), FIXTURES):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        docs[result.document["titel"]["de"]] = result.document

    atelier = docs["SonntagsAtelier"]
    assert atelier["zielgruppen"] == ["kinder", "jugendliche", "familien"]
    assert atelier["kategorien"] == ["lernen", "machen"]
    # "Konzert, Theater, Kino" is one category: a concert is no Kino
    konzert = docs["«Komm!» Barocke Adventsmusik zur Mittagszeit"]
    assert konzert["kategorien"] == ["machen"]
    assert "zielgruppen" not in konzert
    assert docs["Gymnastik 60+ –-- in Bewegung bleiben"]["zielgruppen"] == ["senioren"]
    assert docs["gesundbewegen"]["kategorien"] == ["spielen"]
    # no category: the defaults, no audience
    tanz = docs["Freier Tanz mit der Stella Glitter Band"]
    assert tanz["kategorien"] == ["treffen"]
    assert "zielgruppen" not in tanz
