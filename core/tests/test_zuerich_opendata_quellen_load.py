from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
QUARTIERTREFF = INSTANCE / "quellen" / "stadt-zuerich-quartiertreff.yml"
SPIELPLAETZE = INSTANCE / "quellen" / "stadt-zuerich-spielplaetze.yml"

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


def merkmal_labels(source, gruppe: str) -> dict[str, list[str]]:
    labels: dict[str, list[str]] = {}
    for entry in source.mapping["merkmale"]["list"]:
        fields = entry["object"]
        if fields["gruppe"]["const"] != gruppe:
            continue
        label = fields["bezeichnung"]["object"]["de"]["const"]
        labels[label] = list(fields["werte"]["list"])
    return labels


def test_both_zuerich_opendata_sources_load_without_network():
    quartiertreff = load_quelle_file(QUARTIERTREFF)
    spielplaetze = load_quelle_file(SPIELPLAETZE)

    for source in (quartiertreff, spielplaetze):
        assert source.adapter == "geojson"
        assert source.entitaet == "treffpunkt"
        assert source.aktiv is True
        assert source.frequenz == "monatlich"
        assert source.lizenz == "cc0"
        assert source.external_id_path == "properties.poi_id"
        assert source.mapping["titel"] == "properties.name"
        assert source.mapping["adresse"] == "properties.adresse"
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
    assert quartiertreff.defaults == {"kategorien": ["treffen"]}
    assert quartiertreff.media is None

    assert spielplaetze.id == "stadt-zuerich-spielplaetze"
    assert spielplaetze.url == SPIELPLAETZE_URL
    assert spielplaetze.public_url == (
        "https://data.stadt-zuerich.ch/dataset/geo_poi_oeffentliche_spielplaetze"
    )
    assert spielplaetze.defaults == {"kategorien": ["spielen"]}


def test_kontakt_and_beschreibung_come_from_shared_source_fields():
    for path in (QUARTIERTREFF, SPIELPLAETZE):
        source = load_quelle_file(path)
        assert source.mapping["kontakt"]["object"] == {
            "website": "properties.www",
            "email": "properties.mail",
            "telefonnummern": {"list": ["properties.tel", "properties.tel2"]},
        }
        assert source.mapping["beschreibung"] == {
            "path": "properties.bemerkung",
            "transform": "html_text",
        }


def test_every_weekday_field_is_mapped_and_guards_its_own_schedule():
    for path in (QUARTIERTREFF, SPIELPLAETZE):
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
            # Every weekday used inside the schedule has to guard it, otherwise
            # a record whose only usable day is missing from ``when`` would
            # emit a schedule without ``wochentage``.
            assert set(schedule["when"]) == set(expected.values())


def test_zuerich_catalogue_values_map_onto_generic_merkmale_groups():
    quartiertreff = load_quelle_file(QUARTIERTREFF)
    spielplaetze = load_quelle_file(SPIELPLAETZE)

    assert merkmal_labels(quartiertreff, "zugaenglichkeit") == {
        "Hindernisfreiheit": ["properties.hindernisfreiheit"],
        "Behindertenparkplatz": ["properties.behindertenparkplatz"],
    }
    assert merkmal_labels(quartiertreff, "ausstattung") == {
        "Infrastruktur": ["properties.infrastruktur"],
    }
    assert merkmal_labels(quartiertreff, "zielgruppe") == {}
    assert merkmal_labels(quartiertreff, "hinweis") == {}

    assert merkmal_labels(spielplaetze, "zielgruppe") == {
        "Eignung": ["properties.eignung"],
    }
    assert merkmal_labels(spielplaetze, "ausstattung") == {
        "Spielgeräte": ["properties.geraete"],
        "Elemente": ["properties.elemente"],
        "Infrastruktur": ["properties.infrastruk", "properties.infrastruktur"],
    }
    assert merkmal_labels(spielplaetze, "hinweis") == {
        "Besonderes": ["properties.besonderes"],
    }
    assert merkmal_labels(spielplaetze, "zugaenglichkeit") == {
        "Hindernisfreiheit": ["properties.hindernisfreiheit"],
        "Behindertenparkplatz": ["properties.behindertenparkplatz"],
    }

    for source in (quartiertreff, spielplaetze):
        for entry in source.mapping["merkmale"]["list"]:
            assert set(entry["when"]) == set(entry["object"]["werte"]["list"])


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


def test_publish_internet_never_filters_either_source():
    for path in (QUARTIERTREFF, SPIELPLAETZE):
        assert "publish_internet" not in path.read_text(encoding="utf-8")
