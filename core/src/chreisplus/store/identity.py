from __future__ import annotations

import hashlib
import re
import unicodedata

PREFIX = {
    "treffpunkt": "tp",
    "aktivitaet": "ak",
    "ressource": "rs",
    "organisation": "og",
}


def upsert_key(source_id: str, raw_external_id: str) -> str:
    return f"{source_id}:{raw_external_id}"


def slugify(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text)
    ascii_text = folded.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_text).strip("-").lower()
    return slug


def assign_id_and_slug(
    entitaet: str,
    titel_de: str,
    upsert_key: str,
    mapping_slug: str | None,
) -> tuple[str, str]:
    slug = (
        mapping_slug
        or f"{slugify(titel_de)}-{hashlib.sha256(upsert_key.encode()).hexdigest()[:8]}"
    )
    prefix = PREFIX[entitaet]
    return f"{prefix}_{slug}", slug
