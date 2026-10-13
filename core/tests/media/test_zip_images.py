from __future__ import annotations

import hashlib
import stat
import struct
import zlib
from dataclasses import replace
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_BZIP2, ZIP_DEFLATED, ZIP_STORED, ZipFile

import pytest

from chreisplus.media import zip_images
from chreisplus.media.zip_images import MediaArchiveError, prepare_zip_images
from chreisplus.register.models import MediaConfig, MediaLimits, Source

JPEG = b"\xff\xd8\xff\xe0" + b"test-jpeg"
PNG = b"\x89PNG\r\n\x1a\n" + b"test-png"
WEBP = b"RIFF\x0c\x00\x00\x00WEBP" + b"test-webp"


def make_zip(entries: dict[str, bytes]) -> bytes:
    out = BytesIO()
    with ZipFile(out, "w", compression=ZIP_STORED) as archive:
        for name, body in entries.items():
            archive.writestr(name, body)
    return out.getvalue()


def corrupt_deflate_zip(name: str, body: bytes) -> bytes:
    out = BytesIO()
    with ZipFile(out, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(name, body)
    payload = bytearray(out.getvalue())
    local = payload.index(b"PK\x03\x04")
    name_length = struct.unpack_from("<H", payload, local + 26)[0]
    extra_length = struct.unpack_from("<H", payload, local + 28)[0]
    compressed_start = local + 30 + name_length + extra_length
    payload[compressed_start] = payload[compressed_start] & ~0b111 | 0b110
    return bytes(payload)


def bzip2_zip(name: str, body: bytes, *, corrupt: bool = False) -> bytes:
    out = BytesIO()
    with ZipFile(out, "w", compression=ZIP_BZIP2) as archive:
        archive.writestr(name, body)
    payload = bytearray(out.getvalue())
    if corrupt:
        local = payload.index(b"PK\x03\x04")
        name_length = struct.unpack_from("<H", payload, local + 26)[0]
        extra_length = struct.unpack_from("<H", payload, local + 28)[0]
        compressed_start = local + 30 + name_length + extra_length
        payload[compressed_start] ^= 0xFF
    return bytes(payload)


def encrypted_zip(name: str, body: bytes) -> bytes:
    payload = bytearray(make_zip({name: body}))
    local = payload.index(b"PK\x03\x04")
    central = payload.index(b"PK\x01\x02")
    struct.pack_into(
        "<H", payload, local + 6, struct.unpack_from("<H", payload, local + 6)[0] | 1
    )
    struct.pack_into(
        "<H",
        payload,
        central + 8,
        struct.unpack_from("<H", payload, central + 8)[0] | 1,
    )
    return bytes(payload)


def nul_name_zip(name: str, body: bytes, index: int) -> bytes:
    encoded = name.encode()
    replacement = encoded[:index] + b"\0" + encoded[index + 1 :]
    return make_zip({name: body}).replace(encoded, replacement)


def media_config() -> MediaConfig:
    return MediaConfig(
        type="zip_images",
        url="file:images.zip",
        record_key="properties.poi_id",
        path_regex=r"^(?P<key>[^/]+)/image/.+$",
        limit=1,
        bild_herkunft="open_data",
        source_url="https://data.example.org/images.zip",
        limits=MediaLimits(
            max_archive_bytes=10_000,
            max_entries=20,
            max_file_bytes=1_000,
            max_total_uncompressed_bytes=5_000,
        ),
    )


def source_with(media: MediaConfig | None = None) -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": "City"},
        adapter="geojson",
        url="file:places.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="cc0",
        aktiv=True,
        media=media or media_config(),
    )


def expected_url(key: str, archive_path: str, extension: str) -> str:
    digest = hashlib.sha256(f"{key}\0{archive_path}".encode()).hexdigest()[:20]
    return f"/bilder/places/{digest}{extension}"


def assert_no_staging(instance_dir: Path) -> None:
    media_parent = instance_dir / "data" / "bilder"
    assert not media_parent.exists() or not list(media_parent.glob(".places.staging-*"))


def test_zuerich_layout_uses_dotted_record_key_and_natural_order(tmp_path: Path):
    entries = {
        "sp001/image/sp001_Name_10.JPG.jpg": JPEG,
        "sp001/image/sp001_Name_2.JPG.jpg": JPEG,
        "sp001/image/sp001_Name_1.JPG.jpg": JPEG,
    }
    records = [
        {"properties": {"poi_id": "sp001"}},
        {"properties": {"poi_id": "sp002"}},
    ]

    prepared = prepare_zip_images(make_zip(entries), records, source_with(), tmp_path)

    archive_path = "sp001/image/sp001_Name_1.JPG.jpg"
    assert prepared.bilder_by_key == {
        "sp001": [
            {
                "bild_url": expected_url("sp001", archive_path, ".jpg"),
                "bild_quelle_url": "https://data.example.org/images.zip",
                "bild_herkunft": "open_data",
                "bild_urheber": "City",
                "bild_lizenz": "cc0",
            }
        ],
        "sp002": [],
    }
    assert prepared.stats.matched == 3
    assert prepared.stats.selected == 1
    assert prepared.stats.missing == 1
    prepared.cleanup()


def test_deep_layout_has_stable_distinct_path_derived_urls(tmp_path: Path):
    media = replace(
        media_config(),
        record_key="name",
        path_regex=r"^bilder/orte/(?P<key>[^/]+)/originale/.+$",
        limit=3,
    )
    source = source_with(media)
    records = [{"name": "Park A"}]
    base_paths = [
        "bilder/orte/Park A/originale/bild_2.jpg",
        "bilder/orte/Park A/originale/bild_10.jpg",
        "bilder/orte/Park A/originale/bild_20.jpg",
    ]

    prepared = prepare_zip_images(
        make_zip({path: JPEG for path in reversed(base_paths)}),
        records,
        source,
        tmp_path,
    )
    before = [image["bild_url"] for image in prepared.bilder_by_key["Park A"]]
    assert before == [expected_url("Park A", path, ".jpg") for path in base_paths]
    assert len(set(before)) == 3

    earlier = "bilder/orte/Park A/originale/bild_1.jpg"
    with_earlier = prepare_zip_images(
        make_zip({path: JPEG for path in [*base_paths, earlier]}),
        records,
        source,
        tmp_path,
    )
    after = [image["bild_url"] for image in with_earlier.bilder_by_key["Park A"]]
    assert after == [
        expected_url("Park A", earlier, ".jpg"),
        expected_url("Park A", base_paths[0], ".jpg"),
        expected_url("Park A", base_paths[1], ".jpg"),
    ]
    assert after[1:] == before[:2]
    assert prepared.stats.selected == 3
    prepared.cleanup()
    with_earlier.cleanup()


def test_natural_sort_ties_are_independent_of_archive_order(tmp_path: Path):
    media = replace(media_config(), limit=2)
    paths = ["places/image/a01.jpg", "places/image/A1.jpg"]
    records = [{"properties": {"poi_id": "places"}}]

    prepared = prepare_zip_images(
        make_zip({path: JPEG for path in paths}),
        records,
        source_with(media),
        tmp_path,
    )

    assert [image["bild_url"] for image in prepared.bilder_by_key["places"]] == [
        expected_url("places", path, ".jpg") for path in reversed(paths)
    ]
    prepared.cleanup()


@pytest.mark.parametrize(
    "name",
    [
        "/places/image/a.jpg",
        "../places/image/a.jpg",
        "places/../image/a.jpg",
        r"places\image\a.jpg",
        "C:/places/image/a.jpg",
        "C:places/image/a.jpg",
    ],
)
def test_unsafe_archive_path_raises_and_cleans_staging(tmp_path: Path, name: str):
    with pytest.raises(MediaArchiveError):
        prepare_zip_images(
            make_zip({name: JPEG}),
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_nul_in_archive_path_raises_and_cleans_staging(tmp_path: Path):
    name = "places/image/a.jpg"
    payload = nul_name_zip(name, JPEG, name.index("a.jpg"))
    with pytest.raises(MediaArchiveError):
        prepare_zip_images(
            payload,
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_encrypted_entry_raises_and_cleans_staging(tmp_path: Path):
    with pytest.raises(MediaArchiveError, match="encrypted"):
        prepare_zip_images(
            encrypted_zip("places/image/a.jpg", JPEG),
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_directory_entries_are_ignored(tmp_path: Path):
    payload = make_zip(
        {
            "places/": b"",
            "places/image/": b"",
            "places/image/a.png": PNG,
        }
    )
    prepared = prepare_zip_images(
        payload,
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    assert prepared.stats.matched == 1
    assert prepared.stats.invalid == 0
    prepared.cleanup()


def test_invalid_candidates_increment_invalid_without_failing_archive(tmp_path: Path):
    payload = make_zip(
        {
            "places/image/a.jpg": b"not-a-jpeg",
            "places/image/b.gif": b"GIF89a",
            "places/image/c.png": PNG,
        }
    )
    prepared = prepare_zip_images(
        payload,
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    assert prepared.stats.invalid == 2
    assert prepared.stats.matched == 1
    assert prepared.stats.selected == 1
    assert len(prepared.bilder_by_key["places"]) == 1
    prepared.cleanup()


def test_valid_webp_is_staged_with_canonical_extension(tmp_path: Path):
    archive_path = "places/image/a.WEBP"
    prepared = prepare_zip_images(
        make_zip({archive_path: WEBP}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )

    assert prepared.bilder_by_key["places"][0]["bild_url"] == expected_url(
        "places", archive_path, ".webp"
    )
    assert next(prepared.staging_dir.iterdir()).read_bytes() == WEBP
    prepared.cleanup()


def test_fake_webp_increments_invalid(tmp_path: Path):
    prepared = prepare_zip_images(
        make_zip({"places/image/a.webp": b"RIFF\x0c\x00\x00\x00NOPE"}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )

    assert prepared.stats.invalid == 1
    assert prepared.stats.selected == 0
    prepared.cleanup()


def test_records_without_usable_record_key_count_as_missing(tmp_path: Path):
    records = [
        {"properties": {}},
        {"properties": {"poi_id": None}},
        {"properties": {"poi_id": ""}},
    ]

    prepared = prepare_zip_images(make_zip({}), records, source_with(), tmp_path)

    assert prepared.bilder_by_key == {}
    assert prepared.stats.selected == 0
    assert prepared.stats.missing == 3
    prepared.cleanup()


def test_numeric_record_key_is_coerced_like_external_ids(tmp_path: Path):
    archive_path = "42/image/a.jpg"
    prepared = prepare_zip_images(
        make_zip({archive_path: JPEG}),
        [{"properties": {"poi_id": 42}}],
        source_with(),
        tmp_path,
    )

    assert prepared.stats.selected == 1
    assert prepared.stats.missing == 0
    assert prepared.bilder_by_key["42"][0]["bild_url"] == expected_url(
        "42", archive_path, ".jpg"
    )
    prepared.cleanup()


def test_all_record_keys_missing_still_counts_archive_orphans(tmp_path: Path):
    records = [{"properties": {}}, {"properties": {"poi_id": None}}]

    prepared = prepare_zip_images(
        make_zip({"sp001/image/a.jpg": JPEG}),
        records,
        source_with(),
        tmp_path,
    )

    assert prepared.stats.selected == 0
    assert prepared.stats.missing == 2
    assert prepared.stats.orphaned == 1
    prepared.cleanup()


def test_valid_image_for_unknown_key_is_orphaned(tmp_path: Path):
    prepared = prepare_zip_images(
        make_zip({"unknown/image/a.jpg": JPEG}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    assert prepared.stats.orphaned == 1
    assert prepared.stats.missing == 1
    assert prepared.bilder_by_key == {"places": []}
    prepared.cleanup()


@pytest.mark.parametrize(
    ("limits", "entries", "message"),
    [
        (
            {"max_entries": 1},
            {"places/image/a.jpg": JPEG, "places/image/b.jpg": JPEG},
            "entries",
        ),
        (
            {"max_file_bytes": len(JPEG) - 1},
            {"places/image/a.jpg": JPEG},
            "file size",
        ),
        (
            {"max_total_uncompressed_bytes": len(JPEG) - 1},
            {"places/image/a.jpg": JPEG},
            "total uncompressed",
        ),
    ],
)
def test_metadata_limit_violation_raises_and_cleans_staging(
    tmp_path: Path,
    limits: dict[str, int],
    entries: dict[str, bytes],
    message: str,
):
    bounded = replace(media_config().limits, **limits)
    source = source_with(replace(media_config(), limits=bounded))
    with pytest.raises(MediaArchiveError, match=message):
        prepare_zip_images(
            make_zip(entries),
            [{"properties": {"poi_id": "places"}}],
            source,
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_archive_payload_limit_raises_without_staging(tmp_path: Path):
    payload = make_zip({"places/image/a.jpg": JPEG})
    limits = replace(media_config().limits, max_archive_bytes=len(payload) - 1)
    source = source_with(replace(media_config(), limits=limits))
    with pytest.raises(MediaArchiveError, match="archive size"):
        prepare_zip_images(
            payload,
            [{"properties": {"poi_id": "places"}}],
            source,
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_malformed_archive_raises_without_staging(tmp_path: Path):
    with pytest.raises(MediaArchiveError, match="invalid ZIP"):
        prepare_zip_images(
            b"not a zip",
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )
    assert_no_staging(tmp_path)


def test_corrupt_deflate_is_wrapped_as_media_archive_error(tmp_path: Path):
    payload = corrupt_deflate_zip("places/image/a.jpg", JPEG + b"A" * 100)

    with pytest.raises(MediaArchiveError, match="invalid ZIP entry data") as caught:
        prepare_zip_images(
            payload,
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )

    assert isinstance(caught.value.__cause__, zlib.error)
    assert_no_staging(tmp_path)


def test_intact_bzip2_is_rejected_as_unsupported_compression(tmp_path: Path):
    with pytest.raises(MediaArchiveError, match="unsupported ZIP compression"):
        prepare_zip_images(
            bzip2_zip("places/image/a.jpg", JPEG),
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )

    assert_no_staging(tmp_path)


def test_corrupt_bzip2_is_rejected_before_body_read(tmp_path: Path):
    with pytest.raises(MediaArchiveError, match="unsupported ZIP compression"):
        prepare_zip_images(
            bzip2_zip("places/image/a.jpg", JPEG, corrupt=True),
            [{"properties": {"poi_id": "places"}}],
            source_with(),
            tmp_path,
        )

    assert_no_staging(tmp_path)


def test_commit_replaces_target_and_cleanup_removes_uncommitted_staging(
    tmp_path: Path,
):
    target = tmp_path / "data" / "bilder" / "places"
    target.mkdir(parents=True)
    (target / "old.jpg").write_bytes(JPEG)
    prepared = prepare_zip_images(
        make_zip({"places/image/new.png": PNG}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    staged_files = {path.name for path in prepared.staging_dir.iterdir()}
    assert stat.S_IMODE(prepared.staging_dir.stat().st_mode) == 0o755

    prepared.commit()

    assert prepared.target_dir == target
    assert {path.name for path in target.iterdir()} == staged_files
    assert stat.S_IMODE(target.stat().st_mode) == 0o755
    assert not (target.parent / ".places.backup").exists()

    uncommitted = prepare_zip_images(
        make_zip({"places/image/new.png": PNG}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    staging_dir = uncommitted.staging_dir
    uncommitted.cleanup()
    assert not staging_dir.exists()


def test_commit_failure_restores_target_and_propagates_then_cleanup(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    target = tmp_path / "data" / "bilder" / "places"
    target.mkdir(parents=True)
    old_file = target / "old.jpg"
    old_file.write_bytes(JPEG)
    prepared = prepare_zip_images(
        make_zip({"places/image/new.png": PNG}),
        [{"properties": {"poi_id": "places"}}],
        source_with(),
        tmp_path,
    )
    staging_dir = prepared.staging_dir
    original_replace = zip_images.os.replace
    failure = OSError("forced staging replace failure")

    def fail_staging_replace(source: Path, destination: Path) -> None:
        if Path(source) == staging_dir and Path(destination) == target:
            raise failure
        original_replace(source, destination)

    monkeypatch.setattr(zip_images.os, "replace", fail_staging_replace)

    with pytest.raises(OSError) as caught:
        prepared.commit()

    assert caught.value is failure
    assert old_file.read_bytes() == JPEG
    assert staging_dir.exists()
    assert not (target.parent / ".places.backup").exists()
    prepared.cleanup()
    assert not staging_dir.exists()
