from __future__ import annotations

from typing import Any

from chreisplus.geo.geocode import clean_address

# Whole-string technical placeholders observed in open data exports. Only exact
# matches are pruned: a value that merely contains one of these spellings, such
# as "Kiosk_NULL", stays untouched.
NULL_MARKERS = {
    "",
    "null",
    ";null",
    "null;",
    "null;null",
    "null;null;",
    "_null",
    "n.a.",
}


def is_usable(value: Any) -> bool:
    return value is not None and value != "" and value != [] and value != {}


def normalize_value(value: Any) -> Any:
    if isinstance(value, str):
        if value.strip().lower() in NULL_MARKERS:
            return None
        return value
    if isinstance(value, list):
        normalized = (normalize_value(item) for item in value)
        return [item for item in normalized if is_usable(item)]
    if isinstance(value, dict):
        normalized = ((key, normalize_value(item)) for key, item in value.items())
        return {key: item for key, item in normalized if is_usable(item)}
    return value


def normalize(doc: dict) -> dict:
    out = {key: normalize_value(value) for key, value in doc.items()}
    adresse = out.get("adresse")
    if isinstance(adresse, str):
        # Line breaks, doubled spaces, a leading "Ort:" label, and repeated
        # segments are cleaned for display and geocoding alike.
        out["adresse"] = clean_address(adresse) or None
    for key in ("titel", "beschreibung"):
        value = out.get(key)
        if isinstance(value, str):
            out[key] = {"de": value}
    return out
