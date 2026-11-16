from __future__ import annotations

import hashlib
import tempfile
from pathlib import Path

from chreisplus.media.zip_images import MediaStats, PreparedMedia, _remove_tree
from chreisplus.register.models import Source
from chreisplus.transform.mapping import get_by_dotted_path

_JPEG = b"\xff\xd8\xff"
_PNG = b"\x89PNG\r\n\x1a\n"


def _extension_for_body(body: bytes) -> str | None:
    if body.startswith(_JPEG):
        return ".jpg"
    if body.startswith(_PNG):
        return ".png"
    if len(body) >= 12 and body.startswith(b"RIFF") and body[8:12] == b"WEBP":
        return ".webp"
    return None


def _record_key(record: dict, source: Source) -> str | None:
    raw = get_by_dotted_path(record, source.external_id_path)
    if raw is None:
        return None
    text = str(raw).strip()
    return text or None


def overlay_local_fotos(
    records: list[dict],
    source: Source,
    instance_dir: Path,
    prepared: PreparedMedia | None,
) -> PreparedMedia | None:
    """Copy configured local files onto matching records, replacing other media."""
    fotos = source.fotos
    if fotos is None:
        return prepared

    attached = 0
    staging: Path | None = prepared.staging_dir if prepared is not None else None
    target = (
        prepared.target_dir
        if prepared is not None
        else Path(instance_dir) / "data" / "bilder" / source.id
    )
    created = False
    try:
        for record in records:
            key = _record_key(record, source)
            if key is None:
                continue
            path = fotos.dateien.get(key)
            if path is None:
                continue
            urheber, quelle_url = fotos.nachweise.get(
                key, (fotos.urheber, fotos.quelle_url)
            )
            lizenz = fotos.lizenzen.get(key, fotos.lizenz)
            body = Path(path).read_bytes()
            extension = _extension_for_body(body)
            if extension is None:
                continue
            if staging is None:
                target.parent.mkdir(parents=True, exist_ok=True)
                for leftover in target.parent.glob(f".{source.id}.staging-*"):
                    if leftover.is_dir():
                        _remove_tree(leftover)
                staging = Path(
                    tempfile.mkdtemp(prefix=f".{source.id}.staging-", dir=target.parent)
                )
                staging.chmod(0o755)
                created = True
            filename = (
                hashlib.sha256(f"{source.id}\0{key}".encode()).hexdigest()[:20]
                + extension
            )
            (staging / filename).write_bytes(body)
            record["_media"] = {
                "bilder": [
                    {
                        "bild_url": f"/bilder/{source.id}/{filename}",
                        "bild_quelle_url": quelle_url,
                        "bild_herkunft": fotos.herkunft,
                        "bild_urheber": urheber,
                        "bild_lizenz": lizenz,
                    }
                ]
            }
            attached += 1
    except Exception:
        if created and staging is not None:
            _remove_tree(staging)
        raise

    if attached == 0:
        if created and staging is not None:
            _remove_tree(staging)
        return prepared
    if prepared is not None:
        return prepared
    assert staging is not None
    return PreparedMedia(
        bilder_by_key={},
        staging_dir=staging,
        target_dir=target,
        stats=MediaStats(
            matched=attached,
            selected=attached,
            missing=0,
            orphaned=0,
            invalid=0,
        ),
    )
