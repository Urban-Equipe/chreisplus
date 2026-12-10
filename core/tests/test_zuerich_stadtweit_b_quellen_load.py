from dataclasses import replace
from datetime import datetime
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.media.local_fotos import overlay_local_fotos
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform import termine as termine_module
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
NOW = "2026-12-10T12:00:00+01:00"


def _doc(row, source):
    result = transform_record(row, source, INSTANCE, now_iso=NOW)
    assert not isinstance(result, TransformError), result.message
    return result.document


def test_tram_museum_agenda_dates_and_images():
    source = load_quelle_file(INSTANCE / "quellen" / "tram-museum.yml")
    assert source.entitaet == "aktivitaet"

    rows = fetch(replace(source, url="file:stadtweit-b/tram-agenda.html"), FIXTURES)

    assert len(rows) == 4
    assert rows[0]["url"].startswith("https://www.tram-museum.ch/agenda/")
    assert rows[0]["image"].startswith("https://www.tram-museum.ch/img/")
    docs = [_doc(row, source) for row in rows]
    assert docs[0]["start"] == "2026-12-13T00:00:00+01:00"
    assert docs[1]["beschreibung"]["de"].startswith("Butch & Sundance")
    # "16./17. Januar 2027" is a two-day span
    assert docs[3]["start"] == "2027-01-16T00:00:00+01:00"
    assert docs[3]["ende"] == "2027-01-17T00:00:00+01:00"
    assert docs[0]["adresse"] == "Forchstrasse 260, 8008 Zürich"


def test_karldergrosse_events_from_cms_api():
    source = load_quelle_file(INSTANCE / "quellen" / "karldergrosse.yml")
    assert source.adapter == "rest"

    rows = fetch(
        replace(source, url="file:stadtweit-b/karldergrosse-posts.json", zeitraum=None),
        FIXTURES,
    )

    assert [row["path"] for row in rows] == [
        "a-place-to-be-together-19",
        "absofckinglutely-3",
        "winterreden-2027-ivo-bieri",
    ]
    docs = [_doc(row, source) for row in rows]
    assert docs[0]["titel"]["de"] == "A Place to Be, Together"
    assert docs[0]["start"].startswith("2026-12-12T13:00:00")
    assert docs[0]["ende"].startswith("2026-12-12T19:00:00")
    assert docs[0]["weblokalisierung"] == (
        "https://www.karldergrosse.ch/programm/veranstaltung/a-place-to-be-together-19/"
    )
    assert docs[0]["treffpunkt_id"] == "tp_karldergrosse"
    assert docs[0]["kategorien"] == ["lernen", "treffen"]


def test_karldergrosse_treffpunkt_credits_photo(tmp_path):
    source = load_quelle_file(INSTANCE / "quellen" / "karldergrosse-treffpunkt.yml")
    assert source.entitaet == "treffpunkt"

    rows = fetch(source, FIXTURES)
    overlay_local_fotos(rows, source, tmp_path, None)
    doc = _doc(rows[0], source)

    assert doc["id"] == "tp_karldergrosse"
    assert doc["adresse"] == "Kirchgasse 14, 8001 Zürich"
    assert doc["kontakt"]["telefonnummern"] == ["044 415 68 60"]
    assert doc["bilder"][0]["bild_urheber"] == "Nelly Rodriguez"


def test_expotranskultur_events_from_embedded_wix_json():
    source = load_quelle_file(INSTANCE / "quellen" / "expotranskultur.yml")
    assert source.json_script_id == "wix-warmup-data"

    rows = fetch(
        replace(source, url="file:stadtweit-b/expotranskultur-kalender.html"),
        FIXTURES,
    )

    assert rows[0]["path"] == "reconnect-with-your-superpowers-2026-11-15-13-30"
    docs = [_doc(row, source) for row in rows]
    assert docs[0]["titel"]["de"] == "Reconnect with your Superpowers"
    assert docs[0]["start"] == "2026-11-15T13:30:00+01:00"
    assert docs[0]["ende"] == "2026-11-15T16:30:00+01:00"
    assert docs[0]["adresse"] == "Langstrasse 200, 8005 Zürich, Schweiz"
    assert docs[0]["weblokalisierung"] == (
        "https://www.expotranskultur.org/event-details/"
        "reconnect-with-your-superpowers-2026-11-15-13-30"
    )
    # the Zoom event has no address, the one in Winterthur is outside the city
    assert docs[1]["adresse"] is None
    assert source.geo is not None and source.geo.drop_outside


def test_kikuka_calendar_with_detail_pages():
    source = load_quelle_file(INSTANCE / "quellen" / "kikuka.yml")
    rows = fetch(replace(source, url="file:stadtweit-b/kikuka-kalender.html"), FIXTURES)

    assert [row["title"] for row in rows] == [
        "Geschichtenzeit",
        "Strom und Magnete",
        "Mit fliegendem Teppich durch die Geschichte",
    ]
    docs = [_doc(row, source) for row in rows]
    assert docs[0]["start"] == "2026-12-10T10:00:00+01:00"
    assert docs[0]["ende"] == "2026-12-10T10:45:00+01:00"
    assert docs[0]["adresse"] == "Witikonerstrasse 397, 8053 Zürich"
    assert "Veranstalter: PBZ Bibliothek Witikon" in docs[0]["beschreibung"]["de"]
    assert rows[0]["image"].startswith("https://kikuka.ch/data/")
    assert docs[1]["adresse"] == "Technoramastrasse 1, 8404 Winterthur"
    assert source.geo is not None and source.geo.drop_outside


def test_pbz_events_get_library_address(monkeypatch):
    # the list dates carry no year: pin "today" so the year is stable
    class _FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 10, 12, 0, tzinfo=tz)

    monkeypatch.setattr(termine_module, "datetime", _FixedDatetime)

    source = load_quelle_file(INSTANCE / "quellen" / "pbz.yml")
    rows = fetch(replace(source, url="file:stadtweit-b/pbz-kalender.html"), FIXTURES)

    assert len(rows) == 3
    docs = [_doc(row, source) for row in rows]
    assert docs[2]["titel"]["de"] == "Geschichtenzeit"
    assert docs[2]["start"] == "2026-12-10T10:00:00+01:00"
    assert docs[2]["ende"] == "2026-12-10T10:45:00+01:00"
    assert docs[2]["adresse"] == "Witikonerstrasse 397, 8053 Zürich"
    assert docs[1]["adresse"] == "Bodenacker 25, 8046 Zürich"
    assert docs[0]["kategorien"] == ["lernen"]
    assert docs[2]["kategorien"] == ["spielen", "lernen"]
    assert rows[1]["image"].startswith("https://www.pbz.ch/app/uploads/")


def test_pbz_treffpunkte_and_ressourcen():
    treff = load_quelle_file(INSTANCE / "quellen" / "pbz-treffpunkt.yml")
    rows = fetch(treff, FIXTURES)
    assert len(rows) == 14
    docs = [_doc(row, treff) for row in rows]
    assert len({doc["id"] for doc in docs}) == 14
    assert docs[0]["id"] == "tp_pbz-altstadt"

    res = load_quelle_file(INSTANCE / "quellen" / "pbz-ressourcen.yml")
    res_docs = [_doc(row, res) for row in fetch(res, FIXTURES)]
    assert {doc["ressourcenart"] for doc in res_docs} == {"raeume", "material"}
