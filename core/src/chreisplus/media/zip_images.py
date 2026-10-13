from __future__ import annotations

import hashlib
import os
import re
import shutil
import tempfile
import zlib
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path, PurePosixPath
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, LargeZipFile, ZipFile, ZipInfo

from chreisplus.media.rights import image_rights
from chreisplus.register.models import MediaConfig, Source
from chreisplus.transform.mapping import get_by_dotted_path

_DRIVE_PREFIX = re.compile(r"^[A-Za-z]:")
_NATURAL_PARTS = re.compile(r"(\d+)")


class MediaArchiveError(ValueError):
    """The ZIP archive violates the configured media safety contract."""


@dataclass(frozen=True)
class MediaStats:
    """Counters for one prepared ZIP image plan.

    ``missing`` counts every input record whose ``record_key`` did not resolve
    to a usable join value, plus every unique usable key that ended the plan
    without a selected image.
    """

    matched: int
    selected: int
    missing: int
    orphaned: int
    invalid: int


@dataclass
class PreparedMedia:
    bilder_by_key: dict[str, list[dict[str, object]]]
    staging_dir: Path
    target_dir: Path
    stats: MediaStats

    def commit(self) -> None:
        commit_prepared_media(self)

    def cleanup(self) -> None:
        cleanup_prepared_media(self)


@dataclass(frozen=True)
class _Candidate:
    key: str
    archive_path: str
    extension: str
    body: bytes


def _remove_tree(path: Path) -> None:
    shutil.rmtree(path, ignore_errors=True)


def commit_prepared_media(prepared: PreparedMedia) -> None:
    prepared.target_dir.parent.mkdir(parents=True, exist_ok=True)
    backup = prepared.target_dir.with_name(f".{prepared.target_dir.name}.backup")
    _remove_tree(backup)
    if prepared.target_dir.exists():
        os.replace(prepared.target_dir, backup)
    try:
        os.replace(prepared.staging_dir, prepared.target_dir)
    except Exception:
        if backup.exists():
            os.replace(backup, prepared.target_dir)
        raise
    else:
        _remove_tree(backup)


def cleanup_prepared_media(prepared: PreparedMedia) -> None:
    _remove_tree(prepared.staging_dir)


def _safe_archive_path(info: ZipInfo) -> str:
    name = info.orig_filename
    if (
        not name
        or name.startswith("/")
        or "\\" in name
        or "\0" in name
        or _DRIVE_PREFIX.match(name)
    ):
        raise MediaArchiveError(f"unsafe ZIP path: {name!r}")
    path = PurePosixPath(name)
    if ".." in path.parts:
        raise MediaArchiveError(f"unsafe ZIP path: {name!r}")
    normalized = str(path)
    if normalized in {"", "."}:
        raise MediaArchiveError(f"unsafe ZIP path: {name!r}")
    return normalized


def _canonical_extension(path: str) -> str | None:
    suffix = PurePosixPath(path).suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return ".jpg"
    if suffix == ".png":
        return ".png"
    if suffix == ".webp":
        return ".webp"
    return None


def _has_image_signature(body: bytes, extension: str) -> bool:
    if extension == ".jpg":
        return body.startswith(b"\xff\xd8\xff")
    if extension == ".png":
        return body.startswith(b"\x89PNG\r\n\x1a\n")
    if extension == ".webp":
        return len(body) >= 12 and body.startswith(b"RIFF") and body[8:12] == b"WEBP"
    return False


def _natural_key(value: str) -> tuple[tuple[int, object], ...]:
    natural_parts = tuple(
        (1, int(part)) if part.isdigit() else (0, part.casefold())
        for part in _NATURAL_PARTS.split(value)
    )
    return (*natural_parts, (2, value))


def coerce_record_key(raw: object) -> str | None:
    """Normalize a media join key the same way runner external IDs are coerced."""
    if raw is None:
        return None
    text = str(raw).strip()
    return text or None


def _usable_record_key(record: dict, media: MediaConfig) -> str | None:
    return coerce_record_key(get_by_dotted_path(record, media.record_key))


def _record_keys(records: list[dict], media: MediaConfig) -> tuple[list[str], int]:
    keys: list[str] = []
    seen: set[str] = set()
    missing_keys = 0
    for record in records:
        key = _usable_record_key(record, media)
        if key is None:
            missing_keys += 1
            continue
        if key not in seen:
            seen.add(key)
            keys.append(key)
    return keys, missing_keys


def _read_candidates(
    payload: bytes,
    media: MediaConfig,
    known_keys: set[str],
) -> tuple[dict[str, list[_Candidate]], int, int, int]:
    limits = media.limits
    try:
        archive = ZipFile(BytesIO(payload))
    except (BadZipFile, LargeZipFile) as exc:
        raise MediaArchiveError("invalid ZIP archive") from exc

    candidates: dict[str, list[_Candidate]] = {key: [] for key in known_keys}
    matched = orphaned = invalid = 0
    normalized_paths: set[str] = set()
    try:
        infos = archive.infolist()
        if len(infos) > limits.max_entries:
            raise MediaArchiveError("ZIP archive exceeds entries limit")

        total_size = 0
        safe_infos: list[tuple[ZipInfo, str]] = []
        for info in infos:
            archive_path = _safe_archive_path(info)
            if archive_path in normalized_paths:
                raise MediaArchiveError(f"duplicate ZIP path: {archive_path!r}")
            normalized_paths.add(archive_path)
            if info.flag_bits & 1:
                raise MediaArchiveError(f"encrypted ZIP entry: {archive_path!r}")
            if info.compress_type not in {ZIP_STORED, ZIP_DEFLATED}:
                raise MediaArchiveError(
                    f"unsupported ZIP compression: {archive_path!r}"
                )
            if info.file_size > limits.max_file_bytes:
                raise MediaArchiveError(
                    f"ZIP entry exceeds file size limit: {archive_path!r}"
                )
            total_size += info.file_size
            if total_size > limits.max_total_uncompressed_bytes:
                raise MediaArchiveError(
                    "ZIP archive exceeds total uncompressed size limit"
                )
            safe_infos.append((info, archive_path))

        path_pattern = re.compile(media.path_regex)
        for info, archive_path in safe_infos:
            if info.is_dir():
                continue
            match = path_pattern.fullmatch(archive_path)
            if match is None:
                continue
            extension = _canonical_extension(archive_path)
            if extension is None:
                invalid += 1
                continue
            try:
                body = archive.read(info)
            except (
                BadZipFile,
                EOFError,
                LargeZipFile,
                NotImplementedError,
                OSError,
                RuntimeError,
                zlib.error,
            ) as exc:
                raise MediaArchiveError(
                    f"invalid ZIP entry data: {archive_path!r}"
                ) from exc
            if len(body) != info.file_size:
                raise MediaArchiveError(f"ZIP entry size mismatch: {archive_path!r}")
            if not _has_image_signature(body, extension):
                invalid += 1
                continue
            key = match.group("key")
            if key not in known_keys:
                orphaned += 1
                continue
            matched += 1
            candidates[key].append(
                _Candidate(
                    key=key,
                    archive_path=archive_path,
                    extension=extension,
                    body=body,
                )
            )
    finally:
        archive.close()
    return candidates, matched, orphaned, invalid


def _filename(candidate: _Candidate) -> str:
    identity = f"{candidate.key}\0{candidate.archive_path}".encode()
    digest = hashlib.sha256(identity).hexdigest()[:20]
    return f"{digest}{candidate.extension}"


def prepare_zip_images(
    payload: bytes,
    records: list[dict],
    source: Source,
    instance_dir: Path,
) -> PreparedMedia:
    media = source.media
    if not isinstance(media, MediaConfig) or media.type != "zip_images":
        raise ValueError("source must define zip_images media")
    if len(payload) > media.limits.max_archive_bytes:
        raise MediaArchiveError("ZIP archive exceeds archive size limit")

    record_keys, missing_keys = _record_keys(records, media)
    candidates, matched, orphaned, invalid = _read_candidates(
        payload,
        media,
        set(record_keys),
    )
    selected_by_key = {
        key: sorted(entries, key=lambda item: _natural_key(item.archive_path))[
            : media.limit
        ]
        for key, entries in candidates.items()
    }

    target_dir = Path(instance_dir) / "data" / "bilder" / source.id
    target_dir.parent.mkdir(parents=True, exist_ok=True)
    staging_dir = Path(
        tempfile.mkdtemp(
            prefix=f".{source.id}.staging-",
            dir=target_dir.parent,
        )
    )
    staging_dir.chmod(0o755)
    bilder_by_key: dict[str, list[dict[str, object]]] = {key: [] for key in record_keys}
    try:
        filenames: set[str] = set()
        for key in record_keys:
            for candidate in selected_by_key[key]:
                filename = _filename(candidate)
                if filename in filenames:
                    raise MediaArchiveError("selected images have a filename collision")
                filenames.add(filename)
                (staging_dir / filename).write_bytes(candidate.body)
                bilder_by_key[key].append(
                    {
                        "bild_url": f"/bilder/{source.id}/{filename}",
                        "bild_quelle_url": media.source_url,
                        "bild_herkunft": media.bild_herkunft,
                        **image_rights(source),
                    }
                )
    except Exception:
        _remove_tree(staging_dir)
        raise

    selected = sum(len(images) for images in bilder_by_key.values())
    missing = missing_keys + sum(not images for images in bilder_by_key.values())
    return PreparedMedia(
        bilder_by_key=bilder_by_key,
        staging_dir=staging_dir,
        target_dir=target_dir,
        stats=MediaStats(
            matched=matched,
            selected=selected,
            missing=missing,
            orphaned=orphaned,
            invalid=invalid,
        ),
    )
