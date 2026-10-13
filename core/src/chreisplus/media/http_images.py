from __future__ import annotations

import hashlib
import json
import shutil
import tempfile
from http.client import InvalidURL
from pathlib import Path

from chreisplus.adapters.files import get_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.media.rights import image_rights
from chreisplus.media.zip_images import MediaStats, PreparedMedia, _remove_tree
from chreisplus.register.models import HttpImagesMediaConfig, Source
from chreisplus.store.identity import upsert_key
from chreisplus.transform.mapping import get_by_dotted_path

_JOINABLE = ("http://", "https://", "file:")


def _usable_image_url(raw: object) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    lowered = text.lower()
    if lowered.startswith(("data:", "javascript:")):
        return None
    if lowered.startswith(_JOINABLE):
        return text
    return None


def _extension_for_body(body: bytes) -> str | None:
    if body.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(body) >= 12 and body.startswith(b"RIFF") and body[8:12] == b"WEBP":
        return ".webp"
    return None


def _digest_name(url: str, extension: str) -> str:
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    return f"{digest}{extension}"


def _digest_prefix(url: str) -> str:
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


def _existing_hashed_file(url: str, *folders: Path) -> Path | None:
    prefix = _digest_prefix(url)
    for folder in folders:
        if not folder.is_dir():
            continue
        for ext in (".jpg", ".png", ".webp"):
            path = folder / f"{prefix}{ext}"
            if path.is_file():
                return path
    return None


def _external_id(record: dict, source: Source) -> str | None:
    raw = get_by_dotted_path(record, source.external_id_path)
    if raw is None:
        return None
    text = str(raw).strip()
    return upsert_key(source.id, text) if text else None


def _bilder_item(source: Source, filename: str, quelle_url: str) -> dict[str, object]:
    media = source.media
    assert isinstance(media, HttpImagesMediaConfig)
    return {
        "bild_url": f"/bilder/{source.id}/{filename}",
        "bild_quelle_url": quelle_url,
        "bild_herkunft": media.bild_herkunft,
        **image_rights(source),
    }


def _copy_stored_bilder(
    stored: list,
    source: Source,
    target_dir: Path,
    staging_dir: Path,
) -> list[dict[str, object]]:
    media = source.media
    assert isinstance(media, HttpImagesMediaConfig)
    prefix = f"/bilder/{source.id}/"
    copied: list[dict[str, object]] = []
    for image in stored:
        if len(copied) >= media.limit:
            break
        if not isinstance(image, dict):
            continue
        bild_url = image.get("bild_url")
        if not isinstance(bild_url, str) or not bild_url.startswith(prefix):
            continue
        name = bild_url[len(prefix) :]
        if not name or "/" in name:
            continue
        src = target_dir / name
        if not src.is_file():
            continue
        dest = staging_dir / name
        if not dest.exists():
            shutil.copyfile(src, dest)
        copied.append(image)
    return copied


def _apply_stored_fallback(
    stored: list,
    source: Source,
    target_dir: Path,
    staging_dir: Path,
    record: dict,
    external_id: str | None,
    bilder_by_key: dict[str, list[dict[str, object]]],
) -> bool:
    copied = _copy_stored_bilder(stored, source, target_dir, staging_dir)
    if not copied:
        return False
    record["_media"] = {"bilder": copied}
    if external_id is not None:
        bilder_by_key[external_id] = copied
    return True


def prepare_http_images(
    records: list[dict],
    source: Source,
    instance_dir: Path,
    *,
    fixtures_dir: Path,
    http: HttpConfig | None,
    index: dict[str, Path],
    skipped_follow: tuple[str, ...],
    followed_ok: dict[str, str],
) -> PreparedMedia:
    media = source.media
    if not isinstance(media, HttpImagesMediaConfig):
        raise TypeError("source must define http_images media")

    target_dir = Path(instance_dir) / "data" / "bilder" / source.id
    bilder_root = target_dir.parent
    bilder_root.mkdir(parents=True, exist_ok=True)
    for leftover in bilder_root.glob(f".{source.id}.staging-*"):
        if leftover.is_dir():
            _remove_tree(leftover)
    staging_dir = Path(
        tempfile.mkdtemp(prefix=f".{source.id}.staging-", dir=bilder_root)
    )
    staging_dir.chmod(0o755)

    skipped = set(skipped_follow)
    by_url: dict[str, dict[str, object]] = {}
    new_downloads = 0
    new_bytes = 0
    invalid = 0
    matched = 0
    selected = 0
    missing = 0
    bilder_by_key: dict[str, list[dict[str, object]]] = {}

    try:
        for record in records:
            external_id = _external_id(record, source)
            image_url = _usable_image_url(get_by_dotted_path(record, media.url_path))
            stored: list | None = None
            if external_id is not None and external_id in index:
                document = json.loads(index[external_id].read_text(encoding="utf-8"))
                raw_bilder = document.get("bilder")
                if isinstance(raw_bilder, list) and raw_bilder:
                    stored = raw_bilder

            reuse_only = image_url is None and (
                external_id in skipped
                or (external_id is not None and external_id not in followed_ok)
            )
            if image_url is None:
                if (
                    reuse_only
                    and stored
                    and _apply_stored_fallback(
                        stored,
                        source,
                        target_dir,
                        staging_dir,
                        record,
                        external_id,
                        bilder_by_key,
                    )
                ):
                    selected += 1
                    matched += 1
                else:
                    missing += 1
                continue

            matched += 1
            cached = by_url.get(image_url)
            existing = _existing_hashed_file(image_url, staging_dir, target_dir)
            if cached is not None:
                item = cached
            elif existing is not None:
                dest = staging_dir / existing.name
                if existing.parent != staging_dir:
                    shutil.copyfile(existing, dest)
                item = _bilder_item(source, dest.name, image_url)
                by_url[image_url] = item
            elif (
                new_downloads >= media.limits.max_entries
                or new_bytes >= media.limits.max_total_bytes
            ):
                if stored and _apply_stored_fallback(
                    stored,
                    source,
                    target_dir,
                    staging_dir,
                    record,
                    external_id,
                    bilder_by_key,
                ):
                    selected += 1
                else:
                    missing += 1
                continue
            else:
                try:
                    body = get_payload(image_url, fixtures_dir, http)
                except (OSError, PermissionError, TimeoutError, ValueError, InvalidURL):
                    if stored and _apply_stored_fallback(
                        stored,
                        source,
                        target_dir,
                        staging_dir,
                        record,
                        external_id,
                        bilder_by_key,
                    ):
                        selected += 1
                    else:
                        missing += 1
                    continue
                if len(body) > media.limits.max_file_bytes:
                    invalid += 1
                    missing += 1
                    continue
                extension = _extension_for_body(body)
                if extension is None:
                    invalid += 1
                    missing += 1
                    continue
                if new_bytes + len(body) > media.limits.max_total_bytes:
                    if stored and _apply_stored_fallback(
                        stored,
                        source,
                        target_dir,
                        staging_dir,
                        record,
                        external_id,
                        bilder_by_key,
                    ):
                        selected += 1
                    else:
                        missing += 1
                    continue
                filename = _digest_name(image_url, extension)
                (staging_dir / filename).write_bytes(body)
                item = _bilder_item(source, filename, image_url)
                by_url[image_url] = item
                new_downloads += 1
                new_bytes += len(body)

            record["_media"] = {"bilder": [item]}
            if external_id is not None:
                bilder_by_key[external_id] = [item]
            selected += 1
    except Exception:
        _remove_tree(staging_dir)
        raise

    return PreparedMedia(
        bilder_by_key=bilder_by_key,
        staging_dir=staging_dir,
        target_dir=target_dir,
        stats=MediaStats(
            matched=matched,
            selected=selected,
            missing=missing,
            orphaned=0,
            invalid=invalid,
        ),
    )
