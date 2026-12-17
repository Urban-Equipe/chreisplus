"""Every Treffpunkt id a source names must belong to a Treffpunkt we define."""

from pathlib import Path

import yaml

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"

# Treffpunkte of OpenData sources: their slug carries a hash of the city's
# record, so they are only known after a run. The run reports an unknown id.
OPENDATA_REFS = {"tp_quartierhaus-kreis-6-e1810c8f"}


def _quellen() -> list[dict]:
    return [
        yaml.safe_load(path.read_text(encoding="utf-8"))
        for path in sorted((INSTANCE / "quellen").glob("*.yml"))
    ]


def _defined_ids() -> set[str]:
    ids = set()
    for quelle in _quellen():
        if quelle["entitaet"] != "treffpunkt":
            continue
        slug = (quelle.get("mapping") or {}).get("slug")
        if isinstance(slug, dict) and "const" in slug:
            ids.add(f"tp_{slug['const']}")
        elif isinstance(slug, str):
            for record in quelle.get("records") or []:
                if record.get(slug):
                    ids.add(f"tp_{record[slug]}")
    return ids


def _named_ids(expression: object) -> set[str]:
    if isinstance(expression, str):
        return {expression} if expression.startswith("tp_") else set()
    if isinstance(expression, dict):
        return set().union(*(_named_ids(value) for value in expression.values()))
    if isinstance(expression, list):
        return set().union(*(_named_ids(value) for value in expression))
    return set()


def test_named_treffpunkt_ids_exist():
    defined = _defined_ids()
    missing = {}
    for quelle in _quellen():
        named = _named_ids((quelle.get("mapping") or {}).get("treffpunkt_id"))
        unknown = named - defined - OPENDATA_REFS
        if unknown:
            missing[quelle["id"]] = sorted(unknown)
    assert not missing
