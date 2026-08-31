from pathlib import Path

from chreisplus.register.models import Source
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.pipeline import TransformError, transform_record

INSTANCE = Path(__file__).resolve().parents[2] / "beispiel-stadt"


def test_load_kategorien_food_make_meet_not_essen():
    cats = load_kategorien(INSTANCE)
    assert cats == {"food", "make", "meet"}
    assert "essen" not in cats


def test_transform_ics_like_record_with_coords_inside_polygon():
    source = Source(
        id="kalender",
        name="Test Kalender",
        organisation={"id": "og_kalender", "name": "Test Org"},
        adapter="ics",
        url="file:fixtures/beispiel.ics",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={
            "titel": "summary",
            "beschreibung": "description",
            "start": "dtstart",
            "ende": "dtend",
            "lat": "lat",
            "lon": "lon",
        },
        kategorien_mapping=None,
        defaults={
            "kategorien": ["meet"],
            "organisation_id": "og_kalender",
        },
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "uid": "evt-1@example.org",
        "summary": "Nachbarschaftstreffen",
        "description": "Treffen im Quartier",
        "dtstart": "2026-08-12T18:00:00+02:00",
        "dtend": "2026-08-12T20:00:00+02:00",
        "lat": 47.38,
        "lon": 8.54,
    }
    now = "2026-08-28T12:00:00+02:00"

    result = transform_record(raw, source, INSTANCE, now_iso=now)

    assert not isinstance(result, TransformError), result
    assert result["titel"] == {"de": "Nachbarschaftstreffen"}
    assert result["kategorien"] == ["meet"]
    assert result["quartier"] == "Testquartier"
    assert result["kreis"] == 1
    assert result["ausserhalb_perimeter"] is False
    assert result["first_seen"] == now
    assert result["source"] == "kalender"
    assert result["source_url"] == source.url
    assert result["lizenz"] == "cc0"
    assert result["external_id"] == "kalender:evt-1@example.org"
    assert result["manuell_bearbeitet"] is False
    assert result["id"].startswith("ak_")
    assert result["organisation_id"] == "og_kalender"


def test_treffpunkt_without_coordinates_sets_ausserhalb_perimeter_null():
    source = Source(
        id="orte",
        name="Test Orte",
        organisation={"id": "og_orte", "name": "Test Org"},
        adapter="rest",
        url="file:fixtures/treffpunkte.json",
        frequenz="taeglich",
        entitaet="treffpunkt",
        external_id_path="id",
        mapping={
            "titel": "title",
            "adresse": "address",
            "lat": "lat",
            "lon": "lon",
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "id": "no-coords-1",
        "title": "Ohne Koordinaten",
        "address": "Unbekannt",
        "lat": None,
        "lon": None,
    }
    now = "2026-08-28T12:00:00+02:00"

    result = transform_record(raw, source, INSTANCE, now_iso=now)

    assert not isinstance(result, TransformError), result
    assert result["lat"] is None
    assert result["lon"] is None
    assert result["quartier"] is None
    assert result["kreis"] is None
    assert result["ausserhalb_perimeter"] is None


def test_organisation_id_uses_name_not_empty_titel():
    source = Source(
        id="verein",
        name="Quartierverein",
        organisation={"name": "Quartierverein"},
        adapter="rest",
        url="file:organisation.json",
        frequenz="taeglich",
        entitaet="organisation",
        external_id_path="id",
        mapping={"name": "name"},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    result = transform_record(
        {"id": "verein-1", "name": "Quartierverein"},
        source,
        INSTANCE,
        now_iso="2026-08-28T12:00:00+02:00",
    )
    assert not isinstance(result, TransformError), result
    assert result["name"] == "Quartierverein"
    assert result["slug"].startswith("quartierverein-")
    assert result["id"].startswith("og_quartierverein-")
    assert not result["id"].startswith("og_-")


def test_treffpunkt_with_url_derives_slug_but_not_treffpunkt_id():
    source = Source(
        id="standorte",
        name="GZ Standorte",
        organisation={"name": "GZ ZH"},
        adapter="crawl",
        url="file:fixtures/gz-zh-standorte.html",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="url",
        mapping={
            "titel": "title",
            "adresse": "address",
            "lat": "lat",
            "lon": "lon",
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://gz-zh.ch/gz-oerlikon/",
        "title": "GZ Oerlikon",
        "address": "Oerlikon",
        "lat": 47.41,
        "lon": 8.54,
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert "treffpunkt_id" not in result
    assert result["slug"] == "gz-oerlikon"
    assert result["id"] == "tp_gz-oerlikon"
    assert "weblokalisierung" not in result


def test_pipeline_applies_termine_and_treffpunkt_and_kategorien():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={"Bewegung/Tanz": ["meet"]},
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "termine_html": (
            "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:00–11:00 Uhr</td></tr>"
            "<tr><td>Mo.</td><td>07.09.2026</td><td>10:00–11:00 Uhr</td></tr></table>"
        ),
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["wiederholung"] == "montags 10:00–11:00 · 2 Termine"
    assert result["treffpunkt_id"] == "tp_gz-oerlikon"
    assert result["kategorien"] == ["meet"]
    assert result["titel"] == {"de": "Yoga"}


def test_non_gz_url_does_not_stamp_null_treffpunkt_id():
    source = Source(
        id="programm",
        name="Programm",
        organisation={"name": "Org"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/programm/nachbarschaft/",
        "title": "Nachbarschaft",
        "nextdate2": "2026-08-31T18:00:00",
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert "treffpunkt_id" not in result


def test_pipeline_one_off_start_has_zurich_offset():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={"Bewegung/Tanz": ["meet"]},
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "termine_html": (
            "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:00–11:00 Uhr</td></tr></table>"
        ),
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["start"] == "2026-08-31T10:00:00+02:00"
    assert result["ende"] == "2026-08-31T11:00:00+02:00"
    assert result["wiederholung"] is None


def test_pipeline_uses_nextdate2_without_termine_table():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={"Bewegung/Tanz": ["meet"]},
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "nextdate2": "2026-08-31T10:15:00",
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["start"] == "2026-08-31T10:15:00+02:00"
    assert result["ende"] is None
    assert result["wiederholung"] is None


def test_pipeline_uses_karte_datum_without_termine_table():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={"Bewegung/Tanz": ["meet"]},
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "karte_datum": "Mo. 31.08.2026 18:00 –19:00 Uhr",
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["start"] == "2026-08-31T18:00:00+02:00"
    assert result["ende"] == "2026-08-31T19:00:00+02:00"
    assert result["wiederholung"] is None
