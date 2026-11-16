import pytest

from chreisplus.transform.validate import SCHEMAS_DIR, validate_entity

ALLOWED = {"food", "make", "meet"}


def test_schemas_dir_exists():
    assert SCHEMAS_DIR.is_dir()
    assert (SCHEMAS_DIR / "treffpunkt.json").is_file()


def _base_tp():
    return {
        "id": "tp_park",
        "external_id": "park:1",
        "slug": "park",
        "source": "park",
        "source_url": "https://example.org/park",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Park"},
        "adresse": "Teststrasse 1, 8000 Zürich",
        "lat": 47.37,
        "lon": 8.54,
        "kategorien": ["meet"],
        "ausserhalb_perimeter": False,
    }


def _base_ak():
    return {
        "id": "ak_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "kategorien": ["meet"],
        "organisation_id": "og_s",
        "start": "2026-08-12T18:00:00+02:00",
    }


def test_treffpunkt_valid():
    assert validate_entity(_base_tp(), "treffpunkt", ALLOWED) == []


def test_treffpunkt_accepts_generic_structured_details():
    doc = _base_tp()
    doc["kategorien"] = ["spielen"]
    doc["kontakt"] = {
        "website": "https://example.org",
        "email": "ort@example.org",
        "telefonnummern": ["+41 44 111 22 33"],
    }
    doc["oeffnungszeiten"] = [
        {
            "bezeichnung": {"de": "Gebäude"},
            "wochentage": {"montag": "09:00–17:00", "sonntag": None},
        }
    ]
    doc["merkmale"] = [
        {
            "gruppe": "ausstattung",
            "bezeichnung": {"de": "Spielgeräte"},
            "werte": ["Schaukel, Rutsche"],
        }
    ]

    assert validate_entity(doc, "treffpunkt", {"spielen"}) == []


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("geraete", ["Schaukel"]),
        (
            "merkmale",
            [
                {
                    "gruppe": "zuerich_katalog",
                    "bezeichnung": {"de": "Katalog"},
                    "werte": ["Wert"],
                }
            ],
        ),
        (
            "merkmale",
            [
                {
                    "gruppe": "ausstattung",
                    "bezeichnung": {"de": "Spielgeräte"},
                    "werte": [],
                }
            ],
        ),
        (
            "oeffnungszeiten",
            [
                {
                    "bezeichnung": {"de": "Gebäude"},
                    "wochentage": {"werktag": "09:00–17:00"},
                }
            ],
        ),
        ("kontakt", {"website": "https://example.org", "fax": "+41 44 111 22 33"}),
        (
            "merkmale",
            [
                {
                    "gruppe": "hinweis",
                    "bezeichnung": {"de": "Info"},
                    "werte": ["Text"],
                    "unexpected": True,
                }
            ],
        ),
    ],
)
def test_treffpunkt_rejects_non_generic_or_invalid_structured_details(field, value):
    doc = _base_tp()
    doc[field] = value
    assert validate_entity(doc, "treffpunkt", ALLOWED)


def test_treffpunkt_and_aktivitaet_accept_optional_bilder():
    bild = {
        "bild_url": "https://example.org/bild.webp",
        "bild_quelle_url": None,
        "bild_herkunft": "erlaubnis",
        "bild_urheber": "Ada Beispiel",
        "bild_lizenz": "cc-by-sa-4.0",
    }
    for entity_type, doc in (("treffpunkt", _base_tp()), ("aktivitaet", _base_ak())):
        doc["bilder"] = [bild]
        assert validate_entity(doc, entity_type, ALLOWED) == []


def test_bilder_reject_invalid_herkunft():
    for entity_type, doc in (("treffpunkt", _base_tp()), ("aktivitaet", _base_ak())):
        doc["bilder"] = [{"bild_herkunft": "scraped"}]
        assert validate_entity(doc, entity_type, ALLOWED)


def test_bilder_reject_unknown_fields():
    for entity_type, doc in (("treffpunkt", _base_tp()), ("aktivitaet", _base_ak())):
        doc["bilder"] = [{"bild_herkunft": "erlaubnis", "unexpected": True}]
        assert validate_entity(doc, entity_type, ALLOWED)


def test_bilder_reject_unknown_lizenz():
    for entity_type, doc in (("treffpunkt", _base_tp()), ("aktivitaet", _base_ak())):
        doc["bilder"] = [{"bild_herkunft": "erlaubnis", "bild_lizenz": "cc-by"}]
        assert validate_entity(doc, entity_type, ALLOWED)


def test_kategorien_string_rejected():
    doc = _base_tp()
    doc["kategorien"] = "meet"
    assert validate_entity(doc, "treffpunkt", ALLOWED)


def test_kategorien_empty_rejected():
    doc = _base_tp()
    doc["kategorien"] = []
    assert validate_entity(doc, "treffpunkt", ALLOWED)


def test_kategorien_two_ok():
    doc = _base_tp()
    doc["kategorien"] = ["food", "meet"]
    assert validate_entity(doc, "treffpunkt", ALLOWED) == []


def test_unknown_kategorie_rejected():
    doc = _base_tp()
    doc["kategorien"] = ["essen"]
    assert validate_entity(doc, "treffpunkt", ALLOWED)


def test_last_seen_in_entity_rejected():
    doc = _base_tp()
    doc["last_seen"] = "2026-01-02T00:00:00+01:00"
    assert validate_entity(doc, "treffpunkt", ALLOWED)


def test_treffpunkt_accepts_weblokalisierung():
    doc = _base_tp()
    doc["weblokalisierung"] = "https://example.org/gz-oerlikon/"
    assert validate_entity(doc, "treffpunkt", ALLOWED) == []


def test_aktivitaet_needs_start_or_rrule():
    doc = {
        "id": "ak_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "kategorien": ["meet"],
        "organisation_id": "og_s",
    }
    assert validate_entity(doc, "aktivitaet", ALLOWED)
    doc["start"] = "2026-08-12T18:00:00+02:00"
    assert validate_entity(doc, "aktivitaet", ALLOWED) == []


def test_aktivitaet_null_start_rejected():
    doc = {
        "id": "ak_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "kategorien": ["meet"],
        "organisation_id": "og_s",
        "start": None,
    }
    assert validate_entity(doc, "aktivitaet", ALLOWED)


def test_aktivitaet_null_location_rejected():
    doc = {
        "id": "ak_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "kategorien": ["meet"],
        "start": "2026-08-12T18:00:00+02:00",
        "treffpunkt_id": None,
        "organisation_id": None,
        "weblokalisierung": None,
    }
    assert validate_entity(doc, "aktivitaet", ALLOWED)


def test_aktivitaet_needs_location_anchor():
    doc = {
        "id": "ak_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "X"},
        "kategorien": ["meet"],
        "start": "2026-08-12T18:00:00+02:00",
    }
    assert validate_entity(doc, "aktivitaet", ALLOWED)


def test_ressource_place_is_optional():
    doc = {
        "id": "rs_k",
        "external_id": "k",
        "slug": "kueche",
        "source": "s",
        "source_url": "https://example.org/k",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Küche"},
        "ressourcenart": "raeume",
        "zugang": "mietbar",
        "kategorien": ["food"],
        "lat": 47.0,
        "lon": 8.0,
    }
    assert validate_entity(doc, "ressource", ALLOWED) == []
    del doc["lat"]
    del doc["lon"]
    assert validate_entity(doc, "ressource", ALLOWED) == []
    doc["treffpunkt_id"] = "tp_park"
    assert validate_entity(doc, "ressource", ALLOWED) == []


def _base_rs(**kwargs):
    doc = {
        "id": "rs_x",
        "external_id": "x",
        "slug": "x",
        "source": "s",
        "source_url": "https://example.org/x",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Raum"},
        "ressourcenart": "raeume",
        "zugang": "mietbar",
        "kategorien": ["meet"],
    }
    doc.update(kwargs)
    return doc


def test_ressource_with_treffpunkt_ok():
    assert (
        validate_entity(_base_rs(treffpunkt_id="tp_park"), "ressource", ALLOWED) == []
    )


def test_ressource_with_own_coords_ok():
    assert (
        validate_entity(
            _base_rs(treffpunkt_id=None, lat=47.38, lon=8.54), "ressource", ALLOWED
        )
        == []
    )


def test_ressource_without_place_ok():
    assert validate_entity(_base_rs(treffpunkt_id=None), "ressource", ALLOWED) == []


def test_ressource_new_arten_and_weblokalisierung_ok():
    for art in ("material", "finanzierung"):
        doc = _base_rs(ressourcenart=art, weblokalisierung="https://example.org/r")
        assert validate_entity(doc, "ressource", ALLOWED) == []


def test_ressource_unknown_art_rejected():
    assert validate_entity(_base_rs(ressourcenart="geld"), "ressource", ALLOWED)
