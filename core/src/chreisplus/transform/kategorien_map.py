from __future__ import annotations


def apply_kategorien_mapping(
    raw_sparten: str | list[str] | None,
    mapping: dict[str, list[str]] | None,
    defaults: list[str] | None,
) -> list[str]:
    """Map comma-separated Sparten to a stable, deduplicated category list."""
    raw_values = [raw_sparten] if isinstance(raw_sparten, str) else raw_sparten or []
    sparten = [
        sparte.strip()
        for raw_value in raw_values
        for sparte in raw_value.split(",")
        if sparte.strip()
    ]

    categories = _stable_unique(
        category
        for sparte in sparten
        for category in (mapping or {}).get(sparte, [])
        if category
    )
    if not categories:
        categories = _stable_unique(category for category in defaults or [] if category)
    if not categories:
        raise ValueError("category mapping produced an empty result")
    return categories


def _stable_unique(values) -> list[str]:
    return list(dict.fromkeys(values))
