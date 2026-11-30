from pathlib import Path

from chreisplus.register.loader import load_quelle_file

INSTANCE = Path(__file__).resolve().parents[2] / "instance-zuerich"


def test_gz_quellen_load():
    aktivitaet = load_quelle_file(INSTANCE / "quellen" / "gz-zh.yml")
    treffpunkt = load_quelle_file(INSTANCE / "quellen" / "gz-zh-standorte.yml")

    assert aktivitaet.adapter == "crawl" and aktivitaet.entitaet == "aktivitaet"
    assert aktivitaet.aktiv is True
    assert aktivitaet.adapter_timeout_s == 1800
    assert aktivitaet.selectors["flags"] == "::attr(class)"
    assert "flags" not in aktivitaet.mapping
    assert treffpunkt.adapter == "crawl" and treffpunkt.entitaet == "treffpunkt"
    assert treffpunkt.aktiv is True
    assert "wordpress_ajax" in (aktivitaet.pagination or {})
    assert aktivitaet.kategorien_mapping is not None
    assert aktivitaet.kategorien_mapping["Film"] == ["lernen"]
    assert aktivitaet.kategorien_mapping["Musik"] == ["machen"]
    assert aktivitaet.kategorien_mapping["Theater"] == ["machen"]
    assert "Film, Musik, Theater" not in aktivitaet.kategorien_mapping
    assert aktivitaet.selectors is not None
    assert aktivitaet.selectors["nextdate2"] == "::attr(data-nextdate2)"
    assert aktivitaet.selectors["nextdate"] == "::attr(data-nextdate)"
    assert treffpunkt.url == "https://gz-zh.ch/standorte/liste/"
    assert treffpunkt.external_id_path == "url"
    assert treffpunkt.item_selector == 'article.gz-item:has(a[href^="/gz-"])'
    assert treffpunkt.selectors["url"] == 'a[href^="/gz-"]::attr(href)'
    assert treffpunkt.mapping["weblokalisierung"] == "url"
    assert treffpunkt.mapping["titel"] == "name"
    assert treffpunkt.mapping["adresse"] == "address"
    assert treffpunkt.mapping["lat"] == "lat"
    assert treffpunkt.mapping["lon"] == "lon"
    assert len(treffpunkt.enrichments) == 1
    enrichment = treffpunkt.enrichments[0]
    assert enrichment.url == "https://gz-zh.ch/standorte/"
    assert enrichment.item_selector == "#map .marker[data-lat][data-lng]"
    assert enrichment.selectors == {
        "url": "a::attr(href)",
        "lat": "::attr(data-lat)",
        "lon": "::attr(data-lng)",
    }
    assert enrichment.primary_key == "url"
    assert enrichment.enrichment_key == "url"
    assert enrichment.fields == ("lat", "lon")
    assert enrichment.required is True
    assert treffpunkt.geo is not None
    assert treffpunkt.geo.required is True
    assert treffpunkt.geo.bounds.min_lat == 47.30
    assert treffpunkt.geo.bounds.max_lat == 47.45
    assert treffpunkt.geo.bounds.min_lon == 8.44
    assert treffpunkt.geo.bounds.max_lon == 8.63
    assert aktivitaet.follow is not None
    assert aktivitaet.follow.url_field == "url"
    assert aktivitaet.follow.exclude == (".social-bookmark-icons",)
    assert aktivitaet.follow.required is False
    assert aktivitaet.mapping["beschreibung"] == {
        "join": [
            {"path": "detail", "transform": "html_text"},
            {"path": "facts_left", "transform": "html_text"},
            {"path": "facts_right", "transform": "html_text"},
        ],
        "separator": "\n",
    }
    from chreisplus.register.models import HttpImagesMediaConfig

    assert aktivitaet.follow.selectors == {
        "detail": ".partial > .col-xl-8 > .row > .col-xl-6:nth-child(2)::html",
        "facts_left": ".partial .col-lg-6:nth-child(1)::html",
        "facts_right": ".partial .col-lg-6:nth-child(2)::html",
        "ort": ".partial h3::labeled(Ort)",
        "image": "img.lozad::attr(data-src)",
    }
    assert aktivitaet.mapping["bilder"] == {"path": "_media.bilder"}
    assert aktivitaet.bildrechte == "urheberrecht-vorbehalten"
    assert isinstance(aktivitaet.media, HttpImagesMediaConfig)
    assert aktivitaet.media.type == "http_images"
    assert aktivitaet.media.url_path == "image"
    assert aktivitaet.media.limit == 1
    assert aktivitaet.media.bild_herkunft == "quelle"
    assert aktivitaet.media.limits.max_file_bytes == 10485760
    assert aktivitaet.media.limits.max_entries == 4000
    assert aktivitaet.media.limits.max_total_bytes == 209715200
    assert treffpunkt.follow is None
    assert treffpunkt.selectors["image"] == "img.lozad::attr(data-src)"
    assert treffpunkt.mapping["bilder"] == {"path": "_media.bilder"}
    assert treffpunkt.bildrechte == "urheberrecht-vorbehalten"
    assert isinstance(treffpunkt.media, HttpImagesMediaConfig)
    assert treffpunkt.media.type == "http_images"
    assert treffpunkt.media.url_path == "image"
    assert treffpunkt.media.limit == 1
    assert treffpunkt.media.bild_herkunft == "quelle"
