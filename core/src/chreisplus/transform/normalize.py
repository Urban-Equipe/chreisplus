from __future__ import annotations


def normalize(doc: dict) -> dict:
    out = dict(doc)
    for key, value in list(out.items()):
        if value == "":
            out[key] = None
        elif key in ("titel", "beschreibung") and isinstance(value, str):
            out[key] = {"de": value}
    return out
