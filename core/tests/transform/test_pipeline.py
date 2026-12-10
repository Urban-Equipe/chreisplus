from dataclasses import replace
from pathlib import Path

import pytest

from chreisplus.geo.geocode import GeoLookup
from chreisplus.register.models import GeoBounds, GeoConfig, Source
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.pipeline import (
    TransformError,
    TransformOutcome,
    transform_record,
)

INSTANCE = Path(__file__).resolve().parents[2] / "beispiel-stadt"
NOW = "2026-08-28T12:00:00+02:00"


def _geo_source(*, geo: GeoConfig | None) -> Source:
    return Source(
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
        defaults={
            "adresse": "Teststrasse 1",
            "kategorien": ["meet"],
        },
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        geo=geo,
    )


GEO = GeoConfig(
    required=True,
    bounds=GeoBounds(
        min_lat=47.30,
        max_lat=47.45,
        min_lon=8.45,
        max_lon=8.65,
    ),
)


class FakeGeocoder:
    def __init__(self, lookup: GeoLookup):
        self.lookup = lookup
        self.calls: list[str] = []

    def geocode(self, address: str) -> GeoLookup:
        self.calls.append(address)
        return self.lookup


def test_geocode_hit_assigns_quartier():
    fake = FakeGeocoder(GeoLookup(kind="hit", lat=47.38, lon=8.54, origin="address"))
    result = transform_record(
        {"id": "a", "title": "A", "address": "Teststrasse 1"},
        _geo_source(geo=None),
        INSTANCE,
        now_iso=NOW,
        geocoder=fake,
    )
    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] == 47.38
    assert result.document["quartier"] == "Testquartier"
    assert result.geocode is fake.lookup
    assert result.issues == ()
    assert fake.calls == ["Teststrasse 1"]


def test_ambiguous_geocode_inside_one_quartier_assigns_it():
    fake = FakeGeocoder(
        GeoLookup(
            kind="ambiguous",
            message="multiple geocoder results",
            points=((47.38, 8.54), (0.0, 0.0)),
        )
    )
    result = transform_record(
        {"id": "a", "title": "A", "address": "Teststrasse 1"},
        _geo_source(geo=None),
        INSTANCE,
        now_iso=NOW,
        geocoder=fake,
    )
    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] == 47.38
    assert result.document["lon"] == 8.54
    assert result.document["quartier"] == "Testquartier"
    assert result.document["kreis"] == 1
    assert result.issues == ()


def test_geocode_miss_on_geo_source_does_not_also_emit_geo_missing():
    fake = FakeGeocoder(GeoLookup(kind="miss", message="no geocoder result"))
    result = transform_record(
        {"id": "a", "title": "A", "address": "Online", "lat": None, "lon": None},
        _geo_source(geo=GEO),
        INSTANCE,
        now_iso=NOW,
        geocoder=fake,
    )
    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] is None
    assert [issue.kind for issue in result.issues] == ["geocode_miss"]
    assert result.geocode is not None and result.geocode.kind == "miss"
    assert fake.calls == ["Online"]


def test_geo_missing_unchanged_when_geocoder_not_used():
    result = transform_record(
        {"id": "a", "title": "A", "lat": None, "lon": None},
        _geo_source(geo=GEO),
        INSTANCE,
        now_iso=NOW,
    )
    assert isinstance(result, TransformOutcome)
    assert [issue.kind for issue in result.issues] == ["geo_missing"]
    assert result.geocode is None


def test_address_only_treffpunkt_validates_null_geo_when_geocoding_skipped():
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
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    result = transform_record(
        {"id": "a", "title": "A", "address": "Teststrasse 1"},
        source,
        INSTANCE,
        now_iso=NOW,
    )
    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] is None
    assert result.document["lon"] is None
    assert result.geocode is None


def test_source_geo_parses_coordinates_before_quartier_assignment():
    result = transform_record(
        {"id": "a", "title": "A", "lat": "47.38", "lon": "8.54"},
        _geo_source(geo=GEO),
        INSTANCE,
        now_iso=NOW,
    )

    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] == 47.38
    assert result.document["lon"] == 8.54
    assert result.document["quartier"] == "Testquartier"
    assert result.issues == ()


@pytest.mark.parametrize(
    ("coordinates", "expected_kind"),
    [
        ((None, None), "geo_missing"),
        (("47.38", None), "geo_invalid"),
        (("north", "8.54"), "geo_invalid"),
        (("nan", "8.54"), "geo_invalid"),
        (("91", "8.54"), "geo_invalid"),
        (("47.38", "181"), "geo_invalid"),
        ((True, "8.54"), "geo_invalid"),
        ((10**400, "8.54"), "geo_invalid"),
        (("47.50", "8.54"), "geo_implausible"),
        (("47.38", "8.70"), "geo_implausible"),
    ],
)
def test_source_geo_clears_invalid_coordinate_pairs(coordinates, expected_kind):
    lat, lon = coordinates

    result = transform_record(
        {"id": "a", "title": "A", "lat": lat, "lon": lon},
        _geo_source(geo=GEO),
        INSTANCE,
        now_iso=NOW,
    )

    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] is None
    assert result.document["lon"] is None
    assert result.document["quartier"] is None
    assert result.document["kreis"] is None
    assert len(result.issues) == 1
    issue = result.issues[0]
    assert issue.kind == expected_kind
    assert issue.severity == "warn"
    assert issue.external_id == "orte:a"
    assert issue.fields == ("lat", "lon")


def test_source_without_geo_preserves_coordinates_and_quartier_assignment():
    result = transform_record(
        {"id": "a", "title": "A", "lat": 47.38, "lon": 8.54},
        _geo_source(geo=None),
        INSTANCE,
        now_iso=NOW,
    )

    assert isinstance(result, TransformOutcome)
    assert result.document["lat"] == 47.38
    assert result.document["lon"] == 8.54
    assert result.document["quartier"] == "Testquartier"
    assert result.issues == ()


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
    assert result.document["titel"] == {"de": "Nachbarschaftstreffen"}
    assert result.document["kategorien"] == ["meet"]
    assert result.document["quartier"] == "Testquartier"
    assert result.document["kreis"] == 1
    assert result.document["ausserhalb_perimeter"] is False
    assert result.document["first_seen"] == now
    assert result.document["source"] == "kalender"
    assert result.document["source_url"] == source.url
    assert result.document["lizenz"] == "cc0"
    assert result.document["external_id"] == "kalender:evt-1@example.org"
    assert result.document["manuell_bearbeitet"] is False
    assert result.document["id"].startswith("ak_")
    assert result.document["organisation_id"] == "og_kalender"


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
    assert result.document["lat"] is None
    assert result.document["lon"] is None
    assert result.document["quartier"] is None
    assert result.document["kreis"] is None
    assert result.document["ausserhalb_perimeter"] is None


def test_pipeline_maps_and_normalizes_generic_treffpunkt_details():
    source = Source(
        id="orte",
        name="Test Orte",
        organisation={"id": "og_orte", "name": "Test Org"},
        adapter="geojson",
        url="file:fixtures/treffpunkte.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.id",
        mapping={
            "titel": "properties.name",
            "adresse": "properties.address",
            "lat": "_geojson.lat",
            "lon": "_geojson.lon",
            "kontakt": {
                "object": {
                    "website": "properties.website",
                    "telefonnummern": {
                        "list": ["properties.phone", "properties.phone_2"]
                    },
                }
            },
            "merkmale": {
                "list": [
                    {
                        "when": "properties.audience",
                        "object": {
                            "gruppe": {"const": "zielgruppe"},
                            "bezeichnung": {
                                "object": {"de": {"const": "Altersgruppe"}}
                            },
                            "werte": {"list": ["properties.audience"]},
                        },
                    }
                ]
            },
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="cc0",
        aktiv=True,
    )
    raw = {
        "properties": {
            "id": "ort-1",
            "name": "Treffpunkt",
            "address": "Teststrasse 1",
            "website": "https://example.org",
            "phone": "+41 44 111 22 33",
            "phone_2": ";null",
            "audience": "0 - 5 Jahre",
        },
        "_geojson": {"lat": 47.38, "lon": 8.54},
    }

    result = transform_record(raw, source, INSTANCE, now_iso=NOW)

    assert isinstance(result, TransformOutcome)
    assert result.document["kontakt"] == {
        "website": "https://example.org",
        "telefonnummern": ["+41 44 111 22 33"],
    }
    assert result.document["merkmale"] == [
        {
            "gruppe": "zielgruppe",
            "bezeichnung": {"de": "Altersgruppe"},
            "werte": ["0 - 5 Jahre"],
        }
    ]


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
    assert result.document["name"] == "Quartierverein"
    assert result.document["slug"].startswith("quartierverein-")
    assert result.document["id"].startswith("og_quartierverein-")
    assert not result.document["id"].startswith("og_-")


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
    assert "treffpunkt_id" not in result.document
    assert result.document["slug"] == "gz-oerlikon"
    assert result.document["id"] == "tp_gz-oerlikon"
    assert "weblokalisierung" not in result.document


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
    assert result.document["wiederholung"] == "montags 10:00–11:00 | 2 Termine"
    assert result.document["treffpunkt_id"] == "tp_gz-oerlikon"
    assert result.document["kategorien"] == ["meet"]
    assert result.document["titel"] == {"de": "Yoga"}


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
    assert "treffpunkt_id" not in result.document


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
    assert result.document["start"] == "2026-08-31T10:00:00+02:00"
    assert result.document["ende"] == "2026-08-31T11:00:00+02:00"
    assert result.document["wiederholung"] is None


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
    assert result.document["start"] == "2026-08-31T10:15:00+02:00"
    assert result.document["ende"] is None
    assert result.document["wiederholung"] is None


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
    assert result.document["start"] == "2026-08-31T18:00:00+02:00"
    assert result.document["ende"] == "2026-08-31T19:00:00+02:00"
    assert result.document["wiederholung"] is None


def test_occurrences_set_wiederholung(tmp_path: Path):
    source = Source(
        id="cal",
        name="Cal",
        organisation={"name": "Org"},
        adapter="rest",
        url="file:x.json",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="path",
        mapping={"titel": "heading", "weblokalisierung": "href"},
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "path": "/de/serie.html",
        "heading": "Serie",
        "href": "https://example.org/de/serie.html",
        "karte_datum": "01.01.2020",
        "occurrences": [
            {"start": "2026-09-23T15:00:00", "ende": "2026-09-23T16:00:00"},
            {"start": "2026-09-30T15:00:00", "ende": "2026-09-30T16:00:00"},
        ],
    }
    outcome = transform_record(raw, source, INSTANCE, now_iso=NOW)
    assert isinstance(outcome, TransformOutcome)
    assert outcome.document["start"] is None
    assert outcome.document["wiederholung"] == "mittwochs 15:00–16:00 | 2 Termine"


def test_missing_name_with_replace_titel_rejects_the_treffpunkt():
    source = Source(
        id="stadt-zuerich-nachbarschaftshilfe",
        name="Nachbarschaftshilfe",
        organisation={"id": "og_nh", "name": "Stadt Zürich"},
        adapter="geojson",
        url="file:fixtures/nachbarschaftshilfe.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={
            "titel": {
                "replace": "properties.name",
                "from": "NBH",
                "to": "Nachbarschaftshilfe",
            },
            "adresse": "properties.adresse",
            "lat": "_geojson.lat",
            "lon": "_geojson.lon",
        },
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"], "adresse": None},
        lizenz="cc0",
        bildrechte="urheberrecht-vorbehalten",
        aktiv=True,
    )
    raw = {
        "properties": {"poi_id": "nh-1", "adresse": "Idastrasse 1"},
        "_geojson": {"lat": 47.38, "lon": 8.54},
    }

    result = transform_record(raw, source, INSTANCE, now_iso=NOW)

    assert isinstance(result, TransformError)
    assert any("titel" in field for field in result.fields)


def _ressource_source() -> Source:
    return Source(
        id="hilfe",
        name="Test Hilfe",
        organisation={"id": "og_hilfe", "name": "Test Org"},
        adapter="rest",
        url="file:fixtures/hilfe.json",
        frequenz="taeglich",
        entitaet="ressource",
        external_id_path="id",
        mapping={"titel": "title", "lat": "lat", "lon": "lon"},
        kategorien_mapping=None,
        defaults={
            "kategorien": ["meet"],
            "ressourcenart": "unterstuetzung",
            "zugang": "frei_nutzbar",
        },
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        geo=None,
    )


def test_ressource_with_coordinates_gets_quartier():
    result = transform_record(
        {"id": "a", "title": "Hilfe", "lat": 47.38, "lon": 8.54},
        _ressource_source(),
        INSTANCE,
        now_iso=NOW,
    )

    assert isinstance(result, TransformOutcome)
    assert result.document["quartier"] == "Testquartier"
    assert result.document["ausserhalb_perimeter"] is False


def _zielgruppen_source(*, defaults_zg=None, mapping=None) -> Source:
    base = _ressource_source()
    defaults = dict(base.defaults or {})
    if defaults_zg is not None:
        defaults["zielgruppen"] = defaults_zg
    return replace(
        base,
        mapping={**base.mapping, "zielgruppen": "publikum"},
        defaults=defaults,
        zielgruppen_mapping=mapping,
    )


def _zielgruppen_doc(source: Source, **raw) -> dict:
    result = transform_record(
        {"id": "a", "title": "Hilfe", **raw}, source, INSTANCE, now_iso=NOW
    )
    assert isinstance(result, TransformOutcome)
    return result.document


def test_zielgruppen_mapping_sorted_and_unknown_dropped():
    source = _zielgruppen_source(mapping={"Senior": "senioren", "Kids": "kinder"})
    doc = _zielgruppen_doc(source, publikum="Senioren, Kids, Hunde")
    assert doc["zielgruppen"] == ["kinder", "senioren"]


def test_zielgruppen_default_when_field_missing():
    doc = _zielgruppen_doc(_zielgruppen_source(defaults_zg=["erwachsene"]))
    assert doc["zielgruppen"] == ["erwachsene"]


def test_zielgruppen_absent_without_data_or_default():
    source = _zielgruppen_source(mapping={"Kids": "kinder"})
    doc = _zielgruppen_doc(source, publikum="Hunde")
    assert "zielgruppen" not in doc


def test_ressource_without_coordinates_has_no_quartier():
    result = transform_record(
        {"id": "a", "title": "Hilfe"},
        _ressource_source(),
        INSTANCE,
        now_iso=NOW,
    )

    assert isinstance(result, TransformOutcome)
    assert "quartier" not in result.document
