from pathlib import Path

import pytest

from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.mapping import evaluate_expression

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
QUARTIERTREFF = INSTANCE / "quellen" / "stadt-zuerich-quartiertreff.yml"
SPIELPLAETZE = INSTANCE / "quellen" / "stadt-zuerich-spielplaetze.yml"
PARK = INSTANCE / "quellen" / "stadt-zuerich-park.yml"
JUGENDTREFF = INSTANCE / "quellen" / "stadt-zuerich-jugendtreff.yml"
NACHBARSCHAFTSHILFE = INSTANCE / "quellen" / "stadt-zuerich-nachbarschaftshilfe.yml"
TOURISMUS = INSTANCE / "quellen" / "zuerich-tourismus.yml"

OPENDATA_QUELLEN = (
    QUARTIERTREFF,
    SPIELPLAETZE,
    PARK,
    JUGENDTREFF,
    NACHBARSCHAFTSHILFE,
    TOURISMUS,
)
QUARTIERTREFF_FAMILY = (QUARTIERTREFF, PARK, JUGENDTREFF)

QUARTIERTREFF_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Quartiertreff"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_quartiertreffhaus_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
SPIELPLAETZE_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/POI_oeffentliche_Spielplaetze"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_spielplatz_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
PARK_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Park"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_park_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
JUGENDTREFF_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Jugendtreff"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_jugendtreff_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
NACHBARSCHAFTSHILFE_URL = (
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Nachbarschaftshilfe"
    "?SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature"
    "&TYPENAME=poi_nachbarschaftshilfe_view"
    "&OUTPUTFORMAT=geojson&SRSNAME=EPSG%3A4326"
)
ARCHIVE_URL = (
    "https://www.ogd.stadt-zuerich.ch/geoportal_data_static/fotos-der-spielplaetze.zip"
)

WEEKDAYS = (
    ("montag", "mo"),
    ("dienstag", "di"),
    ("mittwoch", "mi"),
    ("donnerstag", "do"),
    ("freitag", "fr"),
    ("samstag", "sa"),
    ("sonntag", "so"),
)
BEREICHE = (("Gebäude", "gebaeude"), ("Schalter", "schalter"))
TEXT_CLEANUP = ["html_text", "drop_null_segments"]

ADDRESS_EXPRESSION = {
    "join": [
        {"coalesce": ["properties.adresse", "properties.strasse"]},
        {"join": ["properties.plz", "properties.ort"], "separator": " "},
    ],
    "separator": ", ",
}


def merkmale(source) -> dict[tuple[str, str], list]:
    """Group and label of every Merkmal mapped to its ``werte`` expressions."""
    out: dict[tuple[str, str], list] = {}
    for entry in source.mapping["merkmale"]["list"]:
        fields = entry["object"]
        key = (
            fields["gruppe"]["const"],
            fields["bezeichnung"]["object"]["de"]["const"],
        )
        out[key] = list(fields["werte"]["list"])
    return out


def test_all_zuerich_opendata_sources_load_without_network():
    quartiertreff = load_quelle_file(QUARTIERTREFF)
    spielplaetze = load_quelle_file(SPIELPLAETZE)
    park = load_quelle_file(PARK)
    jugendtreff = load_quelle_file(JUGENDTREFF)
    nachbarschaftshilfe = load_quelle_file(NACHBARSCHAFTSHILFE)
    tourismus = load_quelle_file(TOURISMUS)

    for source in (quartiertreff, spielplaetze, park, jugendtreff):
        assert source.entitaet == "treffpunkt"
    assert nachbarschaftshilfe.entitaet == "ressource"
    for source in (
        quartiertreff,
        spielplaetze,
        park,
        jugendtreff,
        nachbarschaftshilfe,
    ):
        assert source.adapter == "geojson"
        assert source.aktiv is True
        assert source.frequenz == "monatlich"
        assert source.lizenz == "cc0"
        assert source.external_id_path == "properties.poi_id"
        assert source.mapping["lat"] == "_geojson.lat"
        assert source.mapping["lon"] == "_geojson.lon"
        assert source.geo is not None
        assert source.geo.required is True
        assert source.geo.bounds.min_lat == 47.30
        assert source.geo.bounds.max_lat == 47.45
        assert source.geo.bounds.min_lon == 8.44
        assert source.geo.bounds.max_lon == 8.63

    assert quartiertreff.id == "stadt-zuerich-quartiertreff"
    assert quartiertreff.url == QUARTIERTREFF_URL
    assert quartiertreff.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_quartiertreff"
    )
    assert quartiertreff.media is None
    assert quartiertreff.mapping["bilder"] == {"path": "_media.bilder"}
    assert quartiertreff.fotos is not None
    assert quartiertreff.fotos.herkunft == "erlaubnis"
    assert quartiertreff.fotos.lizenz == "cc-by-sa-4.0"
    assert quartiertreff.fotos.urheber == "Urban Equipe, 2026"
    assert quartiertreff.fotos.quelle_url == "https://urban-equipe.ch"
    assert quartiertreff.fotos.dateien["qt018"].endswith(
        "kulturbahnhof_affoltern_kubaa.jpeg"
    )
    assert quartiertreff.fotos.dateien["qt015"].endswith(
        "quartiertreff_hirslanden.jpeg"
    )

    assert spielplaetze.id == "stadt-zuerich-spielplaetze"
    assert spielplaetze.url == SPIELPLAETZE_URL
    assert spielplaetze.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_poi_oeffentliche_spielplaetze"
    )
    assert spielplaetze.fotos is not None
    assert spielplaetze.fotos.lizenz == "cc-by-sa-4.0"
    assert spielplaetze.fotos.urheber == "Urban Equipe, 2026"
    assert spielplaetze.fotos.quelle_url == "https://urban-equipe.ch"
    assert len(spielplaetze.fotos.dateien) == 20
    assert "sp192" in spielplaetze.fotos.dateien
    assert spielplaetze.fotos.dateien["sp052"].endswith("artergut.jpeg")
    assert spielplaetze.fotos.nachweise["sp180"][0].startswith(
        "Baugeschichtliches Archiv"
    )
    assert spielplaetze.fotos.lizenzen["sp137"] == "public-domain-mark"

    assert park.id == "stadt-zuerich-park"
    assert park.url == PARK_URL
    assert park.public_url == "https://data.stadt-zuerich.ch/dataset/geo_park"
    assert park.media is None
    assert park.bildrechte == "urheberrecht-vorbehalten"
    assert park.mapping["bilder"] == {"path": "_media.bilder"}
    assert park.fotos is not None
    assert park.fotos.herkunft == "erlaubnis"
    assert park.fotos.lizenz == "cc-by-sa-4.0"
    assert park.fotos.urheber == "Urban Equipe, 2026"
    assert park.fotos.quelle_url == "https://urban-equipe.ch"
    assert len(park.fotos.dateien) == 46
    assert "pa046" in park.fotos.dateien
    assert park.fotos.dateien["pa025"].endswith("villa_hohenbühl.jpeg")
    assert park.fotos.dateien["pa104"].endswith("kantonsspital.jpeg")
    assert park.fotos.dateien["pa111"].endswith("polyterrasse.jpeg")
    assert park.fotos.nachweise["pa041"][0].startswith("Baugeschichtliches Archiv")
    assert park.fotos.dateien["pa022"].endswith("buerkliplatz.jpg")

    assert jugendtreff.id == "stadt-zuerich-jugendtreff"
    assert jugendtreff.url == JUGENDTREFF_URL
    assert jugendtreff.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_jugendtreff"
    )
    assert jugendtreff.media is None
    assert jugendtreff.mapping["bilder"] == {"path": "_media.bilder"}
    assert jugendtreff.fotos is not None
    assert jugendtreff.fotos.lizenz == "cc-by-sa-4.0"
    assert jugendtreff.fotos.urheber == "Urban Equipe, 2026"
    assert jugendtreff.fotos.quelle_url == "https://urban-equipe.ch"
    assert jugendtreff.fotos.dateien["jt012"].endswith("OJA_affoltern.jpeg")

    assert nachbarschaftshilfe.id == "stadt-zuerich-nachbarschaftshilfe"
    assert nachbarschaftshilfe.url == NACHBARSCHAFTSHILFE_URL
    assert nachbarschaftshilfe.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_nachbarschaftshilfe"
    )
    assert nachbarschaftshilfe.media is None
    assert nachbarschaftshilfe.bildrechte == "urheberrecht-vorbehalten"
    assert nachbarschaftshilfe.defaults == {
        "ressourcenart": "unterstuetzung",
        "zugang": "auf_anfrage",
        "kategorien": [],
    }
    assert nachbarschaftshilfe.mapping["titel"] == {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }
    assert nachbarschaftshilfe.mapping["beschreibung"] == {
        "path": "properties.bemerkung",
        "transform": TEXT_CLEANUP,
    }
    weblokalisierung = nachbarschaftshilfe.mapping["weblokalisierung"]
    assert (
        evaluate_expression(
            {
                "properties": {
                    "poi_id": "nsh006",
                    "www": "http://www.nachbarschaftshilfe.ch",
                }
            },
            weblokalisierung,
        )
        == "https://www.nachbarschaftshilfe.ch/hilfe-finden/kreis-9"
    )
    assert (
        evaluate_expression(
            {
                "properties": {
                    "poi_id": "nsh3422",
                    "www": "http://www.nachbarschaftshilfe.ch/",
                }
            },
            weblokalisierung,
        )
        == "http://www.nachbarschaftshilfe.ch/"
    )

    assert tourismus.id == "zuerich-tourismus"
    assert tourismus.adapter == "rest"
    assert tourismus.entitaet == "treffpunkt"
    assert tourismus.aktiv is True
    assert tourismus.frequenz == "monatlich"
    assert tourismus.lizenz == "cc-by-sa"
    assert tourismus.external_id_path == "identifier"
    assert tourismus.url == "https://www.zuerich.com/en/api/v2/data"
    assert tourismus.public_url == "https://www.zuerich.com/en/open-data-version-20"
    assert tourismus.merge is None
    assert tourismus.records_path is None
    assert [v["params"]["id"] for v in tourismus.variants] == [
        "160",
        "141",
        "132",
        "72",
        "96",
        "158",
        "161",
    ]
    assert tourismus.mapping["lat"] == "geoCoordinates.latitude"
    assert tourismus.mapping["lon"] == "geoCoordinates.longitude"
    assert tourismus.geo is not None
    assert tourismus.geo.required is True
    assert tourismus.geo.drop_outside is True
    assert tourismus.geo.bounds.min_lat == 47.30
    assert tourismus.defaults == {"kategorien": ["treffen"], "adresse": None}
    assert tourismus.kategorien_mapping["Park"] == ["spielen"]
    assert tourismus.media is not None
    assert tourismus.media.type == "http_images"
    assert tourismus.media.url_path == "image.url"
    assert tourismus.mapping["bilder"] == {"path": "_media.bilder"}


@pytest.mark.parametrize(
    ("path", "kategorie"),
    [
        (QUARTIERTREFF, "treffen"),
        (SPIELPLAETZE, "spielen"),
        (PARK, "spielen"),
        (JUGENDTREFF, "treffen"),
    ],
)
def test_address_is_composed_generically_and_stays_a_present_field(path, kategorie):
    source = load_quelle_file(path)

    assert source.mapping["adresse"] == ADDRESS_EXPRESSION
    # ``adresse`` is a required entity field, so the composed expression needs a
    # declared empty value for records without any address component.
    assert source.defaults == {"kategorien": [kategorie], "adresse": None}


def test_only_the_playground_titles_are_folded():
    for path in (QUARTIERTREFF, PARK, JUGENDTREFF):
        assert load_quelle_file(path).mapping["titel"] == "properties.name"
    assert load_quelle_file(NACHBARSCHAFTSHILFE).mapping["titel"] == {
        "replace": "properties.name",
        "from": "NBH",
        "to": "Nachbarschaftshilfe",
    }
    assert load_quelle_file(SPIELPLAETZE).mapping["titel"] == {
        "path": "properties.name",
        "transform": "collapse_doubled_text",
    }


def test_kontakt_and_beschreibung_come_from_shared_source_fields():
    for path in (*QUARTIERTREFF_FAMILY, SPIELPLAETZE):
        source = load_quelle_file(path)
        assert source.mapping["kontakt"]["object"] == {
            "website": "properties.www",
            "email": "properties.mail",
            "telefonnummern": {"list": ["properties.tel", "properties.tel2"]},
        }
    for path in QUARTIERTREFF_FAMILY:
        assert load_quelle_file(path).mapping["beschreibung"] == {
            "path": "properties.bemerkung",
            "transform": TEXT_CLEANUP,
        }


def test_playground_beschreibung_comes_from_besonderes():
    assert load_quelle_file(SPIELPLAETZE).mapping["beschreibung"] == {
        "path": "properties.besonderes",
        "transform": TEXT_CLEANUP,
    }


def test_every_weekday_field_is_mapped_and_guards_its_own_schedule():
    for path in (*QUARTIERTREFF_FAMILY, SPIELPLAETZE):
        source = load_quelle_file(path)
        schedules = source.mapping["oeffnungszeiten"]["list"]
        assert len(schedules) == len(BEREICHE)
        for schedule, (label, bereich) in zip(schedules, BEREICHE, strict=True):
            fields = schedule["object"]
            assert fields["bezeichnung"]["object"]["de"]["const"] == label
            expected = {
                tag: f"properties.oeffnungszeiten_{bereich}_{kurz}"
                for tag, kurz in WEEKDAYS
            }
            assert fields["wochentage"]["object"] == expected
            assert set(schedule["when"]) == set(expected.values())


HINDERNISFREIHEIT = "properties.hindernisfreiheit"
BEDARFE = (
    ("Rollstuhl", "rollstuhl"),
    ("Gehbehinderung", "gehbehinderung"),
    ("Blind", "blind"),
    ("Sehbehinderung", "sehbehinderung"),
    ("Gehörlos", "gehoerlos"),
    ("Schwerhörig", "schwerhoerig"),
)


def rollstuhl_wc(path: str) -> dict:
    return {
        "lookup": {"match": path, "pattern": "(Behinderten-WC|Barrierefreies WC)"},
        "values": {
            "Behinderten-WC": "Rollstuhlgängiges WC",
            "Barrierefreies WC": "Rollstuhlgängiges WC",
        },
    }


def zugaenglichkeit(vor_ort: list) -> dict[tuple[str, str], list]:
    """The readable Zugänglichkeit merkmale shared by the Zürich catalogues."""
    out: dict[tuple[str, str], list] = {
        ("zugaenglichkeit", "Zugang"): [
            {
                "lookup": {"match": HINDERNISFREIHEIT, "pattern": r"^(-?\d+)_"},
                "values": {"1": "Hindernisfrei", "0": None},
            }
        ],
    }
    for label, code in BEDARFE:
        out[("zugaenglichkeit", label)] = [
            {
                "lookup": {
                    "match": HINDERNISFREIHEIT,
                    "pattern": rf"(?:^|;){code}_(-?\d+)",
                },
                "values": {
                    "1": "Zugänglich",
                    "2": "Teilweise zugänglich",
                    "-1": None,
                },
            }
        ]
    out[("zugaenglichkeit", "Vor Ort")] = vor_ort
    out[("zugaenglichkeit", "Weitere Angaben")] = [
        {"match": HINDERNISFREIHEIT, "pattern": r"https?://\S+"}
    ]
    return out


def test_zuerich_catalogue_values_map_onto_generic_merkmale_groups():
    quartiertreff = merkmale(load_quelle_file(QUARTIERTREFF))
    spielplaetze = merkmale(load_quelle_file(SPIELPLAETZE))

    behindertenparkplatz = {
        "lookup": "properties.behindertenparkplatz",
        "values": {"-1": "Parkplatz für Menschen mit Behinderung", "0": None},
    }
    assert quartiertreff == {
        **zugaenglichkeit(
            [behindertenparkplatz, rollstuhl_wc("properties.infrastruktur")]
        ),
        ("ausstattung", "Infrastruktur"): [
            {"path": "properties.infrastruktur", "transform": TEXT_CLEANUP}
        ],
        ("hinweis", "Betriebsferien Gebäude"): [
            {
                "lookup": "properties.isbetriebsferien_gebaeude",
                # Parks spell the flag J/N, the other catalogues 1/0.
                "values": {"1": "Ja", "J": "Ja", "0": None, "N": None},
            }
        ],
        ("hinweis", "Anreise (ZVV)"): [
            "properties.zvv_label",
            "properties.zvv_link",
        ],
    }

    for path in (PARK, JUGENDTREFF):
        assert merkmale(load_quelle_file(path)) == quartiertreff

    assert spielplaetze == {
        ("zielgruppe", "Eignung"): ["properties.eignung"],
        ("hinweis", "Art der Anlage"): ["properties.typ"],
        ("ausstattung", "Spielgeräte"): [
            {"path": "properties.geraete", "transform": TEXT_CLEANUP}
        ],
        ("ausstattung", "Elemente"): [
            {"path": "properties.elemente", "transform": TEXT_CLEANUP}
        ],
        ("ausstattung", "Infrastruktur"): [
            {"path": "properties.infrastruk", "transform": TEXT_CLEANUP},
            {"path": "properties.infrastruktur", "transform": TEXT_CLEANUP},
        ],
        **zugaenglichkeit(
            [
                rollstuhl_wc("properties.infrastruk"),
                rollstuhl_wc("properties.infrastruktur"),
            ]
        ),
        ("hinweis", "Anreise (ZVV)"): [
            "properties.zvv_label",
            "properties.zvv_link",
        ],
    }


def test_playgrounds_drop_the_disabled_parking_field_that_carries_no_value():
    # All 188 live features leave `behindertenparkplatz` empty, so mapping it
    # would only add a permanently dead branch.
    vor_ort = merkmale(load_quelle_file(SPIELPLAETZE))[("zugaenglichkeit", "Vor Ort")]
    assert vor_ort == [
        rollstuhl_wc("properties.infrastruk"),
        rollstuhl_wc("properties.infrastruktur"),
    ]
    text = SPIELPLAETZE.read_text(encoding="utf-8")
    assert "properties.behindertenparkplatz" not in text


def test_every_merkmal_guard_repeats_its_own_value_expression():
    for path in (*QUARTIERTREFF_FAMILY, SPIELPLAETZE):
        source = load_quelle_file(path)
        for entry in source.mapping["merkmale"]["list"]:
            assert entry["when"] == entry["object"]["werte"]["list"]


def test_playground_media_joins_the_archive_on_poi_id():
    spielplaetze = load_quelle_file(SPIELPLAETZE)
    media = spielplaetze.media

    assert media is not None
    assert media.type == "zip_images"
    assert media.url == ARCHIVE_URL
    assert media.source_url == ARCHIVE_URL
    assert media.record_key == "properties.poi_id"
    assert media.path_regex == r"^(?P<key>[^/]+)/image/.+$"
    assert media.limit == 1
    assert media.bild_herkunft == "open_data"
    # A path expression, so a playground without an archive folder drops the
    # field instead of writing a schema-invalid ``bilder: null``.
    assert spielplaetze.mapping["bilder"] == {"path": "_media.bilder"}
    # The published archive is ~95 MiB across ~1300 entries, so the limits have
    # to clear the real download instead of only the fixture.
    assert media.limits.max_archive_bytes >= 150 * 1024 * 1024
    assert media.limits.max_entries >= 5_000
    assert media.limits.max_total_uncompressed_bytes >= 200 * 1024 * 1024


def test_publish_internet_never_filters_any_opendata_source():
    for path in OPENDATA_QUELLEN:
        assert "publish_internet" not in path.read_text(encoding="utf-8")
