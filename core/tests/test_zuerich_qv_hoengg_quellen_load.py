from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import (
    TransformError,
    TransformOutcome,
    transform_record,
)
from chreisplus.transform.veranstalter import VeranstalterResolver

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-09-14T12:00:00+02:00"


def test_qv_hoengg_crawl_fetches_listing_fixture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")

    assert source.id == "qv-hoengg"
    assert source.adapter == "crawl"
    assert source.entitaet == "aktivitaet"
    assert source.organisation["name"] == "Quartierverein Zürich-Höngg"
    assert source.url == (
        "https://www.zuerich-hoengg.ch/de/veranstaltungen/alle_anlaesse"
    )
    assert source.pagination is None
    assert "beschreibung" not in (source.selectors or {})
    assert "EventDescription" not in " ".join((source.selectors or {}).values())
    assert source.selectors is not None
    assert source.selectors["karte_datum"] == ".eventItemDate"
    assert "date" not in source.selectors

    # the listing fixture links to the live site, so read it without follow
    listing = replace(source, url="file:qv-hoengg-anlaesse.html", follow=None)
    rows = fetch(listing, FIXTURES)

    assert len(rows) > 1
    for row in rows:
        assert row["title"]
        assert row["karte_datum"]
        assert row["url"]
        assert "/veranstaltungen/detail/" in row["url"]


def test_qv_hoengg_fixture_rows_get_start(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    source = replace(source, url="file:qv-hoengg-anlaesse.html", follow=None)
    rows = fetch(source, FIXTURES)
    resolver = VeranstalterResolver.load(source, tmp_path, NOW)

    outcomes: list[TransformOutcome | TransformError] = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        if isinstance(result, TransformOutcome):
            doc, _ = resolver.apply_to_document(row, result.document)
            outcomes.append(TransformOutcome(document=doc, issues=result.issues))
        else:
            outcomes.append(result)
    errors = [r for r in outcomes if isinstance(r, TransformError)]
    ok = [r for r in outcomes if not isinstance(r, TransformError)]

    assert not errors, errors[0].message
    assert len(ok) == len(rows)
    for result in ok:
        assert result.document["start"]


def _follow_source():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    return replace(source, url="file:qv-hoengg.html")


def test_qv_hoengg_detail_page_gives_place_address_and_text():
    source = _follow_source()
    assert source.follow is not None
    # the picture comes from the listing card, not from the detail page
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert "image" not in source.follow.selectors
    assert source.media is not None
    assert source.media.url_path == "image"

    rows = fetch(source, FIXTURES)

    mittag, apero = rows
    assert mittag["lokal"] == "Hauserstiftung Höngg - Wohnen im Alter"
    assert mittag["adresse"] == "Hohenklingenstrasse 40, 8049 Zürich"
    assert "drei-Gang Mittagessen" in mittag["detail"]
    assert apero["lokal"] == 'Meierhofplatz vor Infozentrum "Höngger Zeitung"'
    assert apero["adresse"] == "Meierhofplatz 2"


def test_qv_hoengg_documents_get_address_and_description():
    source = _follow_source()
    rows = fetch(source, FIXTURES)

    docs = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        docs.append(result.document)

    mittag, apero = docs
    assert mittag["adresse"] == (
        "Hauserstiftung Höngg - Wohnen im Alter, Hohenklingenstrasse 40, 8049 Zürich"
    )
    assert mittag["start"] == "2026-12-06T11:50:00+01:00"
    assert mittag["beschreibung"]["de"].startswith(
        "Das Quartiermittagessen – eine schöne Tradition"
    )
    assert apero["adresse"] == (
        'Meierhofplatz vor Infozentrum "Höngger Zeitung", Meierhofplatz 2'
    )
    assert "Glögg" in apero["beschreibung"]["de"]


def test_qv_hoengg_listing_card_gives_the_event_picture():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    listing = replace(source, url="file:qv-hoengg-anlaesse-bild.html", follow=None)
    rows = fetch(listing, FIXTURES)

    assert len(rows) == 1
    # relative on the page; resolved against the page URL (here the fixture)
    assert "/custom/data/qvhevent/22/hauserstiftung" in rows[0]["image"]


def test_qv_hoengg_category_classes_give_kategorien_and_familien():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-hoengg.yml")
    source = replace(source, url="file:qv-hoengg-anlaesse.html", follow=None)
    rows = fetch(source, FIXTURES)

    def document(row):
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert isinstance(result, TransformOutcome), result
        return result.document

    docs = {row["title"]: document(row) for row in rows}
    assert rows[0]["klassen"] == "eventItem C4"
    # C4 Quartierleben & Begegnung, C5 Wissen & Gesellschaft
    assert docs["Geselliges Quartiermittagessen"]["kategorien"] == ["treffen"]
    assert docs["Dialoganlass für Nachbarsquartiere"]["kategorien"] == ["lernen"]
    assert all("zielgruppen" not in doc for doc in docs.values())
    # C1 Kultur & Freizeit with C3 Familie & Generationen, as for the theatre
    theater = document({**rows[0], "klassen": "eventItem C1 C3"})
    assert theater["kategorien"] == ["machen"]
    assert theater["zielgruppen"] == ["familien"]
