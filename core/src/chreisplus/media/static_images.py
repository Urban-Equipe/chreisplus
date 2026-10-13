from __future__ import annotations

import tempfile
from pathlib import Path

from chreisplus.media.rights import image_rights
from chreisplus.media.zip_images import MediaStats, PreparedMedia, _remove_tree
from chreisplus.register.models import Source, StaticImageMediaConfig


def prepare_static_images(
    records: list[dict],
    source: Source,
    instance_dir: Path,
) -> PreparedMedia:
    """Stage the configured file once and attach it to every record.

    ``MediaStats.matched`` and ``selected`` count records, while one file is
    written.
    """
    media = source.media
    if not isinstance(media, StaticImageMediaConfig):
        raise TypeError("source must define static_image media")
    original = Path(media.file)
    filename = original.name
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
    try:
        payload = original.read_bytes()
        (staging_dir / filename).write_bytes(payload)
        item = {
            "bild_url": f"/bilder/{source.id}/{filename}",
            "bild_quelle_url": None,
            "bild_herkunft": media.bild_herkunft,
            **image_rights(source),
        }
        for record in records:
            record["_media"] = {"bilder": [dict(item)]}
    except Exception:
        _remove_tree(staging_dir)
        raise
    count = len(records)
    return PreparedMedia(
        bilder_by_key={},
        staging_dir=staging_dir,
        target_dir=target_dir,
        stats=MediaStats(
            matched=count,
            selected=count,
            missing=0,
            orphaned=0,
            invalid=0,
        ),
    )
