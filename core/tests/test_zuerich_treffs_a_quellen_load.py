from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def _source(name: str, fixture: str):
    source = load_quelle_file(INSTANCE / "quellen" / f"{name}.yml")
    return replace(source, url=f"file:treffs-a/{fixture}")


def _documents(source):
    rows = fetch(source, FIXTURES)
    documents = []
    for row in rows:
        result = transform_record(row, source, INSTANCE, now_iso=NOW)
        assert not isinstance(result, TransformError), result.message
        documents.append(result.document)
    return rows, documents


@pytest.mark.parametrize(
    ("name", "fixture", "titles", "starts"),
    [
        (
            "baramegge-konzerte",
            "baramegge-konzerte.html",
            ["BARBIE Q.", "ROOT HOG OR DIE"],
            ["2026-12-11T20:00:00+01:00", "2026-12-18T20:00:00+01:00"],
        ),
        (
            "baramegge-events",
            "baramegge-events.html",
            ["X-MAS KARAOKE", "SILVESTERPARTY"],
            ["2026-12-23T20:00:00+01:00", "2026-12-31T21:00:00+01:00"],
        ),
    ],
)
def test_baramegge_programme(name, fixture, titles, starts):
    source = _source(name, fixture)
    _rows, documents = _documents(source)

    assert [doc["titel"]["de"] for doc in documents] == titles
    assert [doc["start"] for doc in documents] == starts
    assert all(doc["treffpunkt_id"] == "tp_bar-am-egge" for doc in documents)
    assert all("Asylstrasse 11" in doc["adresse"] for doc in documents)


def test_schenkhaus_skips_ranges_and_closing_days_and_reads_clean_titles():
    source = _source("schenkhaus", "schenkhaus-agenda.html")
    rows, documents = _documents(source)

    assert [doc["titel"]["de"] for doc in documents] == [
        "Weihnachtsfest",
        "Häkeln & Zimtschnecken",
        "Drinks & Platten:  Silver (Clay) Edition",
    ]
    assert documents[0]["start"] == "2026-12-11T19:00:00+01:00"
    assert documents[1]["start"] == "2026-12-17T18:00:00+01:00"
    assert documents[0]["ende"] == "2026-12-11T22:00:00+01:00"
    assert documents[1]["ende"] == "2026-12-17T20:30:00+01:00"
    assert all(row["image"].startswith("https://schenkhaus.ch/") for row in rows)
    assert documents[0]["weblokalisierung"].endswith(
        "/event/weihnachtsfeier-offenes-singen-2/"
    )


def test_galotti_courses_take_clock_and_description_from_the_detail_page():
    source = _source("galotti-kurse", "galotti-kurse.html")
    _rows, documents = _documents(source)

    assert len(documents) == 4
    jodel = next(doc for doc in documents if doc["titel"]["de"].startswith("Jodel"))
    assert jodel["start"] == "2026-12-12T11:00:00+01:00"
    assert jodel["ende"] == "2026-12-12T16:00:00+01:00"
    assert "Naturjodel" in jodel["beschreibung"]["de"]
    assert jodel["treffpunkt_id"] == "tp_galotti-musikwerkstatt"
    assert "Kosten" in jodel["beschreibung"]["de"]

    # "Kursort:" names another venue: that is the address, no Galotti Treffpunkt
    klagelied = next(doc for doc in documents if doc["titel"]["de"] == "Klagelied")
    assert klagelied["adresse"] == "Quartierhaus Hottingen"
    assert klagelied.get("treffpunkt_id") is None


def test_galotti_events_read_day_and_clock_from_the_detail_page():
    source = _source("galotti-events", "galotti-events.html")
    rows, documents = _documents(source)

    assert rows[0]["ort"] == "Galotti Musikwerkstatt"
    assert documents[0]["titel"]["de"] == "Weihnachts-Singen"
    assert documents[0]["start"] == "2026-12-13T17:00:00+01:00"
    assert documents[0]["ende"] == "2026-12-13T18:30:00+01:00"
    assert documents[0]["adresse"].startswith("Galotti Musikwerkstatt, Hohlstrasse")
    assert documents[0]["treffpunkt_id"] == "tp_galotti-musikwerkstatt"

    # an event at another venue keeps that venue and gets no Galotti Treffpunkt
    assert rows[1]["ort"] == "GZ Oerlikon"
    assert documents[1]["adresse"] == "GZ Oerlikon"
    assert documents[1].get("treffpunkt_id") is None


def test_lokal_fluntern_cards_follow_to_image_and_description():
    source = _source("lokal-fluntern", "lokal-fluntern-programm.html")
    rows, documents = _documents(source)

    assert len(documents) == 3
    assert all(row["image"].startswith("https://static.wixstatic.com/") for row in rows)
    jass = next(doc for doc in documents if doc["titel"]["de"] == "Dunschtigs-Jass")
    assert jass["start"] == "2026-12-10T14:00:00+01:00"
    assert jass["ende"] == "2026-12-10T17:00:00+01:00"
    assert "gejasst" in jass["beschreibung"]["de"]
    assert jass["treffpunkt_id"] == "tp_lokal-fluntern"
    assert jass["adresse"] == "LOKAL Fluntern, Voltastrasse 58, 8044 Zürich"


def test_dynamo_events_resolve_the_teaser_image_through_included():
    source = _source("dynamo-events", "dynamo-events.json")
    rows, documents = _documents(source)

    assert len(documents) == 2
    titles = {doc["titel"]["de"] for doc in documents}
    assert "Resonance Jam Session" in titles
    assert all(doc["start"] and doc["ende"] for doc in documents)
    assert all(doc["zielgruppen"] == ["jugendliche"] for doc in documents)
    # categories from the included terms: Workshops counts, the genres and
    # Konzert keep the defaults
    kategorien = {doc["titel"]["de"]: doc["kategorien"] for doc in documents}
    assert kategorien["Resonance Jam Session"] == ["machen", "lernen"]
    assert kategorien["Mika Noé (ausverkauft)"] == ["machen", "treffen"]
    assert all(
        doc["weblokalisierung"].startswith("https://www.dynamo.ch/veranstaltung/")
        for doc in documents
    )
    large = rows[0]["_related"]["field_teaser_image_extern"]["image_style_uri"]["large"]
    assert large.startswith("https://dynamo.nodehive.app/sites/default/files/")
    assert source.media is not None
    assert source.media.url_path.startswith("_related.")


@pytest.mark.parametrize(
    ("name", "entitaet", "slugs"),
    [
        (
            "treffs-a-treffpunkte",
            "treffpunkt",
            {
                "dynamo",
                "lokal-fluntern",
                "galotti-musikwerkstatt",
                "quartierhaus-kreis-6-garten",
            },
        ),
        ("baramegge-treffpunkt", "treffpunkt", {"bar-am-egge"}),
        ("waldgarten-treffpunkt", "treffpunkt", {"quartiertreff-waldgarten"}),
        (
            "treffs-a-ressourcen",
            "ressource",
            {
                "dynamo-werkbereich",
                "dynamo-mobil",
                "lokal-fluntern-raeume",
                "quartierhaus-kreis-6-raeume",
                "quartiertreff-huettenkopf-raum",
            },
        ),
    ],
)
def test_manual_places_and_resources_map(name, entitaet, slugs):
    source = load_quelle_file(INSTANCE / "quellen" / f"{name}.yml")
    assert source.entitaet == entitaet
    _rows, documents = _documents(source)

    assert {doc["slug"] for doc in documents} == slugs
    if name == "treffs-a-ressourcen":
        tagged = {doc["slug"]: doc.get("zielgruppen") for doc in documents}
        assert tagged["dynamo-werkbereich"] == ["jugendliche"]
        assert tagged["dynamo-mobil"] is None


def test_rest_attach_included_resolves_relationships_only_when_present():
    from chreisplus.adapters.rest import _attach_included

    rows = [
        {
            "relationships": {
                "image": {"data": {"type": "file", "id": "1"}},
                "tags": {
                    "data": [{"type": "tag", "id": "9"}, {"type": "tag", "id": "x"}]
                },
                "none": {"data": None},
            }
        },
        {"title": "no relationships"},
    ]
    included = [
        {"type": "file", "id": "1", "attributes": {"url": "/a.jpg"}},
        {"type": "tag", "id": "9", "attributes": {"name": "Musik"}},
    ]

    _attach_included(rows, included)

    assert rows[0]["_related"] == {
        "image": {"url": "/a.jpg"},
        "tags": [{"name": "Musik"}],
    }
    assert "_related" not in rows[1]

    untouched = [{"relationships": {"image": {"data": {"type": "file", "id": "1"}}}}]
    _attach_included(untouched, None)
    assert "_related" not in untouched[0]


def test_lokal_fluntern_card_date_keeps_the_clock_without_the_detail_page(tmp_path):
    import shutil

    shutil.copytree(FIXTURES / "treffs-a", tmp_path / "treffs-a")
    for detail in (tmp_path / "treffs-a").glob("lokal-fluntern-detail-*.html"):
        detail.unlink()
    source = _source("lokal-fluntern", "lokal-fluntern-programm.html")
    rows = fetch(source, tmp_path)

    assert rows
    assert all(
        "14:00" in (row["karte_datum"] or "") or ":" in row["karte_datum"]
        for row in rows
    )


def _page(items, next_url):
    import json

    body = {"data": items}
    if next_url:
        body["links"] = {"next": {"href": next_url}}
    return json.dumps(body)


def _paged_source(**changes):
    return replace(
        load_quelle_file(INSTANCE / "quellen" / "dynamo-events.yml"),
        url="file:p1.json",
        merge=None,
        external_id_path="id",
        **changes,
    )


def test_rest_follows_next_links_until_the_last_page(tmp_path):
    (tmp_path / "p1.json").write_text(_page([{"id": "a"}], "file:p2.json"))
    (tmp_path / "p2.json").write_text(_page([{"id": "b"}], "file:p3.json"))
    (tmp_path / "p3.json").write_text(_page([{"id": "c"}], None))

    rows = fetch(_paged_source(), tmp_path)

    assert [row["id"] for row in rows] == ["a", "b", "c"]


def test_rest_next_link_cycle_fails_loudly(tmp_path):
    (tmp_path / "p1.json").write_text(_page([{"id": "a"}], "file:p2.json"))
    (tmp_path / "p2.json").write_text(_page([{"id": "b"}], "file:p2.json"))

    with pytest.raises(ValueError, match="cycle"):
        fetch(_paged_source(), tmp_path)
