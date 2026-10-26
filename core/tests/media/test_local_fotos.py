import hashlib
from pathlib import Path

from chreisplus.media.local_fotos import overlay_local_fotos
from chreisplus.media.zip_images import MediaStats, PreparedMedia
from chreisplus.register.models import LocalFotos, Source

JPEG = b"\xff\xd8\xff\xe0test-jpeg"


def _source(
    dateien: dict[str, str],
    nachweise: dict[str, tuple[str, str]] | None = None,
) -> Source:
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
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        fotos=LocalFotos(
            herkunft="erlaubnis",
            lizenz="cc-by-sa-4.0",
            urheber="Urban Equipe, 2026",
            quelle_url="https://urban-equipe.ch",
            dateien=dateien,
            nachweise=nachweise or {},
        ),
    )


def test_overlay_attaches_matching_file_and_skips_the_rest(tmp_path: Path):
    photo = tmp_path / "park.jpeg"
    photo.write_bytes(JPEG)
    records = [
        {"properties": {"poi_id": "pa046"}},
        {"properties": {"poi_id": "other"}},
    ]

    prepared = overlay_local_fotos(
        records,
        _source({"pa046": str(photo)}),
        tmp_path / "instance",
        None,
    )

    filename = hashlib.sha256(b"places\0pa046").hexdigest()[:20] + ".jpg"
    assert prepared is not None
    assert records[0]["_media"]["bilder"] == [
        {
            "bild_url": f"/bilder/places/{filename}",
            "bild_quelle_url": "https://urban-equipe.ch",
            "bild_herkunft": "erlaubnis",
            "bild_urheber": "Urban Equipe, 2026",
            "bild_lizenz": "cc-by-sa-4.0",
        }
    ]
    assert "_media" not in records[1]
    assert (prepared.staging_dir / filename).read_bytes() == JPEG
    prepared.cleanup()


def test_overlay_replaces_an_existing_media_entry(tmp_path: Path):
    photo = tmp_path / "park.jpeg"
    photo.write_bytes(JPEG)
    staging = tmp_path / "staging"
    staging.mkdir()
    (staging / "old.jpg").write_bytes(b"old")
    prepared = PreparedMedia(
        bilder_by_key={},
        staging_dir=staging,
        target_dir=tmp_path / "bilder",
        stats=MediaStats(matched=1, selected=1, missing=0, orphaned=0, invalid=0),
    )
    records = [{"properties": {"poi_id": "pa046"}, "_media": {"bilder": [{"old": 1}]}}]

    overlay_local_fotos(
        records,
        _source({"pa046": str(photo)}),
        tmp_path / "instance",
        prepared,
    )

    assert records[0]["_media"]["bilder"][0]["bild_herkunft"] == "erlaubnis"
    prepared.cleanup()


def test_overlay_uses_a_per_file_credit(tmp_path: Path):
    photo = tmp_path / "park.jpeg"
    photo.write_bytes(JPEG)
    source = _source(
        {"pa041": str(photo)},
        {
            "pa041": (
                "Baugeschichtliches Archiv, Haller Juliet, 2024",
                "https://baz.e-pics.ethz.ch/#detail-asset=db42e898-05e0-4f54-ae04-a41833a0984b",
            )
        },
    )
    records = [{"properties": {"poi_id": "pa041"}}]

    prepared = overlay_local_fotos(records, source, tmp_path / "instance", None)

    bild = records[0]["_media"]["bilder"][0]
    assert bild["bild_urheber"] == "Baugeschichtliches Archiv, Haller Juliet, 2024"
    assert bild["bild_quelle_url"].endswith("db42e898-05e0-4f54-ae04-a41833a0984b")
    assert bild["bild_lizenz"] == "cc-by-sa-4.0"
    prepared.cleanup()
