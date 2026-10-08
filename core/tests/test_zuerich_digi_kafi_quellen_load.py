from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file
from chreisplus.transform.mapping import map_record

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_digi_kafi_quellen_load():
    source = load_quelle_file(INSTANCE / "quellen" / "nbh-kreis2-digi-kafi.yml")

    assert source.adapter == "manuell"
    assert source.entitaet == "aktivitaet"
    assert source.aktiv is True
    assert source.defaults["kategorien"] == ["lernen", "treffen"]
    assert source.defaults["beschreibung"].startswith("Digi-Kafi")

    rows = fetch(source, FIXTURES)
    ids = {row["id"] for row in rows}
    assert "2026-01-27-st-franziskus" in ids
    assert "2026-12-03-bederstrasse" in ids

    mapped = map_record(rows[0], source)
    assert mapped["titel"] == "Digi-Kafi im Zentrum St. Franziskus"
    assert mapped["start"] == "2026-01-27T14:00:00+01:00"
    assert mapped["beschreibung"] == source.defaults["beschreibung"]
    assert mapped["organisation_id"] == "og_nbh-kreis2-digi-kafi"
    assert mapped["weblokalisierung"].endswith("/digi-kafi")
