from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformOutcome, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-11-30T12:00:00+01:00"


def test_qv_zuerich1_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-zuerich1.yml")

    assert source.id == "qv-zuerich1"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.lizenz == "urheberrecht-vorbehalten"
    assert source.organisation["name"] == "Quartierverein Zürich 1 r.d.L."
    assert source.url == "https://www.zuerich1.ch/agenda"
    assert source.pagination is None
    assert "beschreibung" not in (source.selectors or {})
    # place and text come from the listing's hidden details block
    assert source.selectors["ort"].endswith("::labeled(Ort)")
    assert "::html-except(" in source.selectors["detail"]
    assert source.item_selector == ".js-item"
    assert source.selectors is not None
    assert source.selectors["title"] == ".list-item-main h3.h2"
    assert source.selectors["karte_datum"] == ".list-item-main .list-item-date"
    assert source.selectors["url"] == "a.list-ical::attr(href)"
    assert "weblokalisierung" not in (source.mapping or {})
    assert (source.defaults or {}).get("weblokalisierung") == (
        "https://www.zuerich1.ch/agenda"
    )

    rows = fetch(replace(source, url="file:qv-zuerich1-agenda.html"), FIXTURES)

    assert len(rows) >= 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert any(ch.isdigit() for ch in row["karte_datum"])
        assert row["url"]
        assert "ical.php?id=" in row["url"]


def _details_source():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-zuerich1.yml")
    return replace(source, url="file:qv-zuerich1-agenda-details.html")


def test_qv_zuerich1_reads_place_and_text_from_the_listing():
    source = _details_source()
    # everything is on the listing, so no page per entry is fetched
    assert source.follow is None

    rows = fetch(source, FIXTURES)

    schreiben, digi, bewegung = rows
    assert schreiben["ort"] == "Altstadthaus, Obmannamtsgasse 15, 8001 Zürich"
    # the venue follows the organiser's address after a blank line
    assert digi["ort"] == (
        "Verein Nachbarschaftshilfe Kreis 1 & 8, Kirchgasse 13, 8001 Zürich, "
        "Digi Kafi bei Google, Europaallee 36, 8004 Zürich"
    )
    assert bewegung["ort"] == "Kulturhaus Helferei, Kirchgasse 13, 8001 Zürich"
    for row in rows:
        assert "Obmannamtsgasse" not in row["detail"] or row is schreiben
        assert "Google Maps" not in row["detail"]
        assert "list-item-image" not in row["detail"]
        assert ">Ort<" not in row["detail"]


def test_qv_zuerich1_documents_get_address_and_description():
    source = _details_source()
    rows = fetch(source, FIXTURES)

    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs.append(result.document)

    schreiben, digi, bewegung = docs
    assert schreiben["adresse"] == "Altstadthaus, Obmannamtsgasse 15, 8001 Zürich"
    assert schreiben["beschreibung"]["de"].startswith(
        "Literarisches Erzählen im Altstadthaus"
    )
    assert "Infos und Anmeldung" in schreiben["beschreibung"]["de"]
    assert "Digi - Kafi" in digi["beschreibung"]["de"]
    assert bewegung["beschreibung"]["de"].endswith("Ohne Anmeldung.")
    assert "Kirchgasse" not in bewegung["beschreibung"]["de"]


def test_qv_zuerich1_reads_the_event_picture_from_the_details():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-zuerich1.yml")
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.media is not None
    assert source.media.url_path == "image"

    rows = fetch(replace(source, url="file:qv-zuerich1-agenda-bild.html"), FIXTURES)

    with_image, without_image = rows
    # relative on the page; resolved against the page URL (here the fixture)
    assert with_image["image"].endswith(
        "/uploads/images/agenda/default_agenda_22_20261008081739.jpg"
    )
    assert not without_image.get("image")
