from __future__ import annotations

from chreisplus.register.models import Source

_BILD_LIZENZ = frozenset({"cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten"})


def image_rights(source: Source) -> dict[str, object]:
    raw_name = source.organisation.get("name") if source.organisation else None
    urheber = (
        raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    )
    out: dict[str, object] = {"bild_urheber": urheber}
    if source.bildrechte in _BILD_LIZENZ:
        out["bild_lizenz"] = source.bildrechte
    return out
