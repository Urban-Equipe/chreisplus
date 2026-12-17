from dataclasses import replace
from pathlib import Path

from chreisplus.adapters.registry import fetch
from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"
FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_qv_seebach_takes_the_picture_from_the_ics_attach():
    source = load_quelle_file(INSTANCE / "quellen" / "qv-seebach.yml")
    assert source.adapter == "ics"
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.media is not None
    assert source.media.url_path == "attach"
    assert source.mapping["bilder"] == {"path": "_media.bilder"}

    rows = fetch(replace(source, url="file:qv-seebach-bild.ics"), FIXTURES)

    by_title = {row["summary"]: row for row in rows}
    fondue = by_title["Fondue im Dezember: Geselliges Beisammensein"]
    assert fondue["attach"] == (
        "https://seebach.ch/wp-content/uploads/2026/11/"
        "c74c30925dcf3484658a92769c6ba3229449b1f3r0-3s9QDT.jpg"
    )
    assert not by_title["Anlass ohne Bild"].get("attach")
