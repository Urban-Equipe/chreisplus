from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_gz_quellen_load():
    aktivitaet = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    treffpunkt = load_quelle_file(INSTANCE / "quellen" / "gz-zh-standorte.yml")

    assert aktivitaet.adapter == "crawl" and aktivitaet.entitaet == "aktivitaet"
    assert aktivitaet.aktiv is True
    assert treffpunkt.adapter == "crawl" and treffpunkt.entitaet == "treffpunkt"
    assert treffpunkt.aktiv is True
    assert "wordpress_ajax" in (aktivitaet.pagination or {})
    assert aktivitaet.kategorien_mapping is not None
    assert aktivitaet.kategorien_mapping["Film"] == ["machen"]
    assert aktivitaet.kategorien_mapping["Musik"] == ["machen"]
    assert aktivitaet.kategorien_mapping["Theater"] == ["machen"]
    assert "Film, Musik, Theater" not in aktivitaet.kategorien_mapping
    assert aktivitaet.selectors is not None
    assert aktivitaet.selectors["nextdate2"] == "::attr(data-nextdate2)"
    assert aktivitaet.selectors["nextdate"] == "::attr(data-nextdate)"
    assert treffpunkt.url == "https://gz-zh.ch/standorte/liste/"
    assert treffpunkt.external_id_path == "url"
    assert treffpunkt.item_selector == 'article.gz-item[data-link^="/gz-"]'
    assert "weblokalisierung" not in treffpunkt.mapping
