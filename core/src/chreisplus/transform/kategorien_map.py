from __future__ import annotations


def apply_kategorien_mapping(
    raw_sparten: str | list[str] | None,
    mapping: dict[str, list[str]] | None,
    defaults: list[str] | None,
) -> list[str]:
    """Map comma-separated Sparten to a stable, deduplicated category list.

    The Sparten may be a string or a list of strings and lists, as a ``list``
    mapping of several fields yields.
    """
    sparten = [
        sparte.strip()
        for raw_value in _flat(raw_sparten)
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


def _flat(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [text for item in value for text in _flat(item)]
    return []


def _stable_unique(values) -> list[str]:
    return list(dict.fromkeys(values))
