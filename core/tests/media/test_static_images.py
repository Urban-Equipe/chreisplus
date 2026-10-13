from pathlib import Path

from chreisplus.media.static_images import prepare_static_images
from chreisplus.register.models import Source, StaticImageMediaConfig

PNG = b"\x89PNG\r\n\x1a\n" + b"logo"


def _source(path: Path) -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": "City"},
        adapter="geojson",
        url="file:places.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={"titel": "properties.name", "bilder": {"path": "_media.bilder"}},
        kategorien_mapping=None,
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="urheberrecht-vorbehalten",
        aktiv=True,
        media=StaticImageMediaConfig(
            type="static_image",
            file=str(path),
            bild_herkunft="erlaubnis",
        ),
    )


def test_prepare_static_image_copies_one_file_onto_every_record(tmp_path: Path):
    logo = tmp_path / "logo.png"
    logo.write_bytes(PNG)
    records = [
        {"properties": {"poi_id": "a"}},
        {"properties": {"poi_id": "b"}},
    ]

    prepared = prepare_static_images(records, _source(logo), tmp_path / "instance")

    assert prepared.stats.matched == 2
    assert prepared.stats.selected == 2
    assert prepared.stats.missing == 0
    assert prepared.stats.orphaned == 0
    assert prepared.stats.invalid == 0
    staged = list(prepared.staging_dir.iterdir())
    assert [path.name for path in staged] == ["logo.png"]
    assert staged[0].read_bytes() == PNG
    item = {
        "bild_url": "/bilder/places/logo.png",
        "bild_quelle_url": None,
        "bild_herkunft": "erlaubnis",
        "bild_urheber": "City",
        "bild_lizenz": "urheberrecht-vorbehalten",
    }
    assert records[0]["_media"]["bilder"] == [item]
    assert records[1]["_media"]["bilder"] == [item]
    assert records[0]["_media"]["bilder"] is not records[1]["_media"]["bilder"]
    prepared.cleanup()
