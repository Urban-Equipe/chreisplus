from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_gz_quellen_load():
    aktivitaet = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    treffpunkt = load_quelle_file(INSTANCE / "quellen" / "gz-zh-standorte.yml")

    assert aktivitaet.adapter == "crawl" and aktivitaet.entitaet == "aktivitaet"
    assert treffpunkt.adapter == "crawl" and treffpunkt.entitaet == "treffpunkt"
    assert "wordpress_ajax" in (aktivitaet.pagination or {})
