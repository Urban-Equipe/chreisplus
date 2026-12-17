from pathlib import Path

import pytest
import yaml

from chreisplus.register.loader import load_quelle_file, load_register
from chreisplus.transform.validate import validate_quelle

MIN = """
id: gz-test
name: GZ Test
organisation:
  name: GZ Test
  website: https://example.org
adapter: ics
url: file:kalender.ics
frequenz: taeglich
entitaet: aktivitaet
external_id: uid
mapping:
  titel: summary
lizenz: cc0
bildrechte: keine
aktiv: true
"""

GRAPHQL_MIN = """
id: api
name: API
organisation:
  name: Org
  website: https://example.org
adapter: graphql
url: https://example.org/api
frequenz: taeglich
entitaet: aktivitaet
external_id: id
query: "{ ping }"
records_path: items
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_loads_graphql_query_and_records_path(tmp_path: Path):
    path = tmp_path / "api.yml"
    path.write_text(GRAPHQL_MIN, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "graphql"
    assert source.query == "{ ping }"
    assert source.records_path == "items"


def test_graphql_requires_query_and_records_path():
    raw = yaml.safe_load(GRAPHQL_MIN)
    del raw["query"]
    del raw["records_path"]
    assert validate_quelle(raw)


def test_non_graphql_forbids_query_and_records_path():
    raw = yaml.safe_load(MIN)
    raw["query"] = "{ ping }"
    raw["records_path"] = "items"
    assert validate_quelle(raw)


REST_MIN = """
id: search
name: Search
organisation:
  name: Org
  website: https://example.org
adapter: rest
url: https://example.org/search
frequenz: taeglich
entitaet: aktivitaet
external_id: path
records_path: results
params:
  limit: 1000
  q: ""
zeitraum:
  von: heute
  bis: P3M
  param_von: q_date
  param_bis: q_dateend
  format: "%d.%m.%Y"
variants:
  - {}
  - params:
      q_category: events:category/ausstellung
    inject:
      rubrik: Ausstellung
merge:
  key: href
  strip_query: true
  occurrences:
    start: eventDateStart
    ende: eventDateEnd
  strip_prefixes:
    eventLocation: "(weitere Daten vorhanden)"
mapping:
  titel: heading
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_rest_allows_records_path_forbids_query():
    raw = yaml.safe_load(REST_MIN)
    assert validate_quelle(raw) == []
    raw["query"] = "{ ping }"
    assert validate_quelle(raw)


def test_rest_variants_without_merge_are_valid_for_json_arrays():
    raw = yaml.safe_load(REST_MIN)
    del raw["merge"]
    del raw["records_path"]
    assert validate_quelle(raw) == []


def test_rest_merge_still_requires_records_path():
    raw = yaml.safe_load(REST_MIN)
    del raw["records_path"]
    assert validate_quelle(raw)


def test_loads_rest_search_fields(tmp_path: Path):
    path = tmp_path / "search.yml"
    path.write_text(REST_MIN, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.records_path == "results"
    assert source.params == {"limit": "1000", "q": ""}
    assert source.zeitraum == {
        "von": "heute",
        "bis": "P3M",
        "param_von": "q_date",
        "param_bis": "q_dateend",
        "format": "%d.%m.%Y",
    }
    assert len(source.variants) == 2
    assert source.variants[0] == {"params": {}, "inject": {}}
    assert source.variants[1]["params"] == {"q_category": "events:category/ausstellung"}
    assert source.variants[1]["inject"] == {"rubrik": "Ausstellung"}
    assert source.merge["key"] == "href"
    assert source.merge["occurrences"]["start"] == "eventDateStart"


def test_loads_rest_drop_variant(tmp_path: Path):
    raw = yaml.safe_load(REST_MIN)
    raw["variants"].append(
        {
            "params": {"q_target_groups": "events:audience/fachpersonen"},
            "drop": True,
        }
    )
    assert validate_quelle(raw) == []
    path = tmp_path / "search.yml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    source = load_quelle_file(path)
    assert source.variants[-1] == {
        "params": {"q_target_groups": "events:audience/fachpersonen"},
        "inject": {},
        "drop": True,
    }
    raw["variants"][-1]["drop"] = "yes"
    assert validate_quelle(raw)
    raw = yaml.safe_load(REST_MIN)
    raw["variants"].append(
        {
            "params": {"q_target_groups": "events:audience/erwachsene"},
            "exempt": True,
        }
    )
    assert validate_quelle(raw) == []
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    source = load_quelle_file(path)
    assert source.variants[-1] == {
        "params": {"q_target_groups": "events:audience/erwachsene"},
        "inject": {},
        "exempt": True,
    }
    raw["variants"][-1]["drop"] = True
    assert validate_quelle(raw)


def test_load_quelle_file(tmp_path: Path):
    p = tmp_path / "gz-test.yml"
    p.write_text(MIN, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.id == "gz-test"
    assert src.adapter == "ics"
    assert src.external_id_path == "uid"


def test_load_register_reads_yml_only(tmp_path: Path):
    q = tmp_path / "quellen"
    q.mkdir()
    (q / "a.yml").write_text(MIN, encoding="utf-8")
    (q / "note.txt").write_text("ignore", encoding="utf-8")
    sources = load_register(tmp_path)
    assert [s.id for s in sources] == ["gz-test"]


CRAWL = """
id: prog
name: Prog
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:programm.html
frequenz: woechentlich
entitaet: aktivitaet
external_id: url
item_selector: article.grid-item
selectors:
  title: h2
  url: a::attr(href)
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""

ENRICHED_CRAWL = (
    CRAWL
    + """
enrichments:
  - url: file:standorte-map.html
    item_selector: "#map .marker[data-lat][data-lng]"
    selectors:
      url: a::attr(href)
      lat: ::attr(data-lat)
      lon: ::attr(data-lng)
    join:
      primary: url
      enrichment: url
    fields: [lat, lon]
    required: true
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
"""
)


def test_loads_crawl_enrichment_and_geo(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(ENRICHED_CRAWL, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.enrichments[0].primary_key == "url"
    assert source.enrichments[0].fields == ("lat", "lon")
    assert source.enrichments[0].required is True
    assert source.geo is not None
    assert source.geo.bounds.min_lat == 47.30
    assert source.geo.drop_outside is False


def _enriched_crawl_raw() -> dict:
    return yaml.safe_load(ENRICHED_CRAWL)


def _mapped(expression: object) -> dict:
    raw = yaml.safe_load(MIN)
    raw["mapping"]["titel"] = expression
    return raw


@pytest.mark.parametrize(
    "expression",
    [
        {"path": "summary", "transform": "html_text"},
        {"path": "summary", "transform": "collapse_doubled_text"},
        {"path": "summary", "transform": "drop_null_segments"},
        {"path": "summary", "transform": "strip_empty_parens"},
        {"path": "summary", "transform": ["html_text", "drop_null_segments"]},
        {"coalesce": ["summary", {"const": "Ohne Titel"}]},
        {"join": ["summary", "location"], "separator": ", "},
        {"lookup": "summary", "values": {"-1": "Vorhanden", "0": None}},
        {"lookup": "summary", "values": {"1": "Ja"}, "default": None},
        {
            "when": [{"path": "summary", "transform": "drop_null_segments"}],
            "object": {"de": "summary"},
        },
    ],
)
def test_schema_accepts_the_generic_mapping_grammar(expression):
    assert validate_quelle(_mapped(expression)) == []


@pytest.mark.parametrize(
    "expression",
    [
        {"path": "summary", "transform": "template"},
        {"path": "summary", "transform": []},
        {"path": "summary", "transform": ["html_text", "template"]},
        {"coalesce": []},
        {"coalesce": "summary"},
        {"coalesce": ["summary"], "separator": ", "},
        {"join": ["summary"]},
        {"join": [], "separator": ", "},
        {"join": ["summary"], "separator": 3},
        {"separator": ", "},
        {"lookup": "summary"},
        {"values": {"a": "b"}},
        {"lookup": "summary", "values": {}},
        {"lookup": "summary", "values": {"a": ["b"]}},
        {"lookup": "summary", "values": {"a": "b"}, "unexpected": True},
        {"lookup": "summary", "values": {"a": "b"}, "default": ["x"]},
        {"coalesce": ["summary"], "lookup": "summary"},
    ],
)
def test_schema_rejects_unknown_or_conflicting_mapping_keys(expression):
    assert validate_quelle(_mapped(expression))


def test_crawl_enrichment_fields_must_not_be_empty():
    raw = _enriched_crawl_raw()
    raw["enrichments"][0]["fields"] = []
    assert validate_quelle(raw)


@pytest.mark.parametrize("join_key", ["primary", "enrichment"])
def test_crawl_enrichment_requires_both_join_keys(join_key: str):
    raw = _enriched_crawl_raw()
    del raw["enrichments"][0]["join"][join_key]
    assert validate_quelle(raw)


def test_crawl_enrichment_required_must_be_boolean():
    raw = _enriched_crawl_raw()
    raw["enrichments"][0]["required"] = "true"
    assert validate_quelle(raw)


def test_non_crawl_source_rejects_enrichments():
    raw = yaml.safe_load(MIN)
    raw["enrichments"] = _enriched_crawl_raw()["enrichments"]
    assert validate_quelle(raw)


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("min_lat: 47.30", "min_lat: 47.45"),
        ("min_lon: 8.44", "min_lon: 8.63"),
    ],
)
def test_geo_bounds_must_not_be_inverted(tmp_path: Path, old: str, new: str):
    path = tmp_path / "source.yml"
    path.write_text(ENRICHED_CRAWL.replace(old, new), encoding="utf-8")
    with pytest.raises(ValueError, match="^geo bounds are inverted$"):
        load_quelle_file(path)


def test_load_crawl_quelle_copies_selector_fields(tmp_path: Path):
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.adapter == "crawl"
    assert src.item_selector == "article.grid-item"
    assert src.selectors == {"title": "h2", "url": "a::attr(href)"}
    assert src.pagination is None


def test_load_crawl_pagination_rel(tmp_path: Path):
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL + "pagination:\n  rel: next\n", encoding="utf-8")
    src = load_quelle_file(p)
    assert src.pagination == {"rel": "next"}


def test_load_crawl_pagination_url_template(tmp_path: Path):
    extra = "pagination:\n  url_template: '{url}?page={n}'\n  start: 1\n"
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL + extra, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.pagination == {"url_template": "{url}?page={n}", "start": 1}


def test_pagination_rel_and_template_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "item_selector": "article",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "pagination": {"rel": "next", "url_template": "{url}?page={n}"},
    }
    assert validate_quelle(raw)


def test_crawl_without_item_selector_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
    }
    assert validate_quelle(raw)


def test_ics_with_item_selector_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "ics",
        "url": "file:kalender.ics",
        "frequenz": "taeglich",
        "entitaet": "aktivitaet",
        "external_id": "uid",
        "item_selector": "article",
        "mapping": {"titel": "summary"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
    }
    assert validate_quelle(raw)


def test_ics_min_yaml_still_loads(tmp_path: Path):
    p = tmp_path / "gz-test.yml"
    p.write_text(MIN, encoding="utf-8")
    assert load_quelle_file(p).item_selector is None


def test_load_crawl_pagination_wordpress_ajax(tmp_path: Path):
    extra = (
        "pagination:\n"
        "  wordpress_ajax:\n"
        "    action: more_post_ajax\n"
        "    type: angebote\n"
        "    source: default\n"
        "    qty: 2000\n"
    )
    p = tmp_path / "prog.yml"
    p.write_text(CRAWL + extra, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.pagination == {
        "wordpress_ajax": {
            "action": "more_post_ajax",
            "type": "angebote",
            "source": "default",
            "qty": 2000,
        }
    }


def test_pagination_wordpress_ajax_and_rel_is_invalid():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "item_selector": "article",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "pagination": {
            "rel": "next",
            "wordpress_ajax": {"action": "more_post_ajax", "type": "angebote"},
        },
    }
    assert validate_quelle(raw)


GEOJSON_MEDIA_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
public_url: https://data.example.org/places
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.id
mapping:
  titel: properties.name
media:
  type: zip_images
  url: file:images.zip
  record_key: properties.id
  path_regex: ^images/(?P<key>[^/]+)/.+$
  limit: 1
  bild_herkunft: open_data
  source_url: https://data.example.org/images.zip
  limits:
    max_archive_bytes: 250000000
    max_entries: 5000
    max_file_bytes: 20000000
    max_total_uncompressed_bytes: 500000000
lizenz: cc0
bildrechte: cc0
aktiv: true
"""


def test_loads_geojson_public_url_and_zip_media(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(GEOJSON_MEDIA_YML, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "geojson"
    assert source.public_url == "https://data.example.org/places"
    assert source.media is not None
    assert source.media.record_key == "properties.id"
    assert source.media.limit == 1
    assert source.media.limits.max_entries == 5000


@pytest.mark.parametrize(
    "needle,replacement,message",
    [
        ("(?P<key>[^/]+)", "([^/]+)", "named group 'key'"),
        (
            "max_entries: 5000",
            "max_entries: 0",
            r"not valid under any of the given schemas",
        ),
        ("  source_url:", "  unexpected: true\n  source_url:", "unexpected"),
    ],
)
def test_rejects_invalid_media_contract(
    tmp_path: Path, needle: str, replacement: str, message: str
):
    path = tmp_path / "places.yml"
    path.write_text(GEOJSON_MEDIA_YML.replace(needle, replacement), encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        load_quelle_file(path)


REST_MEDIA_YML = """\
id: api-places
name: API Places
organisation:
  name: City
adapter: rest
url: https://example.org/api/places
frequenz: monatlich
entitaet: treffpunkt
external_id: id
mapping:
  titel: name
media:
  type: zip_images
  url: file:images.zip
  record_key: id
  path_regex: ^images/(?P<key>[^/]+)/.+$
  limit: 1
  bild_herkunft: open_data
  source_url: https://data.example.org/images.zip
  limits:
    max_archive_bytes: 250000000
    max_entries: 5000
    max_file_bytes: 20000000
    max_total_uncompressed_bytes: 500000000
lizenz: cc0
bildrechte: cc0
aktiv: true
"""


def test_loads_rest_source_with_media(tmp_path: Path):
    path = tmp_path / "rest.yml"
    path.write_text(REST_MEDIA_YML, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "rest"
    assert source.media is not None
    assert source.media.type == "zip_images"


def test_wordpress_ajax_requires_action_and_type():
    raw = {
        "id": "x",
        "name": "x",
        "organisation": {"name": "x"},
        "adapter": "crawl",
        "url": "file:x.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id": "url",
        "item_selector": "article",
        "selectors": {"title": "h2"},
        "mapping": {"titel": "title"},
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "pagination": {"wordpress_ajax": {"type": "angebote"}},
    }
    assert validate_quelle(raw)


FOLLOW = (
    CRAWL
    + """
follow:
  url: url
  selectors:
    detail: ".partial::html"
  exclude:
    - .social-bookmark-icons
  required: false
"""
)


def test_loads_crawl_follow(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(FOLLOW, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.follow is not None
    assert source.follow.url_field == "url"
    assert source.follow.selectors == {"detail": ".partial::html"}
    assert source.follow.exclude == (".social-bookmark-icons",)
    assert source.follow.required is False


def test_follow_exclude_defaults_to_empty(tmp_path: Path):
    extra = """
follow:
  url: url
  selectors:
    detail: ".partial::html"
  required: false
"""
    path = tmp_path / "source.yml"
    path.write_text(CRAWL + extra, encoding="utf-8")
    assert load_quelle_file(path).follow.exclude == ()


def test_non_crawl_source_rejects_follow():
    raw = yaml.safe_load(MIN)
    raw["follow"] = {
        "url": "url",
        "selectors": {"detail": ".partial::html"},
        "required": False,
    }
    assert validate_quelle(raw)


def test_follow_requires_url_selectors_and_required():
    raw = yaml.safe_load(FOLLOW)
    del raw["follow"]["required"]
    assert validate_quelle(raw)


def test_follow_selectors_must_not_be_empty():
    raw = yaml.safe_load(FOLLOW)
    raw["follow"]["selectors"] = {}
    assert validate_quelle(raw)


def test_loads_adapter_timeout_s(tmp_path: Path):
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 1800
    path = tmp_path / "timed.yml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter_timeout_s == 1800


def test_omitted_adapter_timeout_s_is_none(tmp_path: Path):
    path = tmp_path / "gz-test.yml"
    path.write_text(MIN, encoding="utf-8")
    assert load_quelle_file(path).adapter_timeout_s is None


def test_adapter_timeout_s_rejects_zero_and_negative():
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 0
    assert validate_quelle(raw)
    raw["adapter_timeout_s"] = -1
    assert validate_quelle(raw)


def test_non_crawl_may_set_adapter_timeout_s(tmp_path: Path):
    raw = yaml.safe_load(MIN)
    raw["adapter_timeout_s"] = 0.2
    path = tmp_path / "ics.yml"
    path.write_text(yaml.safe_dump(raw), encoding="utf-8")
    assert load_quelle_file(path).adapter_timeout_s == 0.2


HTTP_IMAGES_YML = """
id: crawl-img
name: Crawl Img
organisation:
  name: Org
  website: https://example.org
adapter: crawl
url: file:list.html
frequenz: taeglich
entitaet: aktivitaet
external_id: url
item_selector: article
selectors:
  title: h2
  url: a::attr(href)
mapping:
  titel: title
  bilder:
    path: _media.bilder
media:
  type: http_images
  url_path: image
  limit: 1
  bild_herkunft: quelle
  limits:
    max_file_bytes: 10485760
    max_entries: 4000
    max_total_bytes: 209715200
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""


def test_loads_http_images_media(tmp_path: Path):
    from chreisplus.register.models import HttpImagesMediaConfig

    path = tmp_path / "crawl.yml"
    path.write_text(HTTP_IMAGES_YML, encoding="utf-8")
    source = load_quelle_file(path)
    assert isinstance(source.media, HttpImagesMediaConfig)
    assert source.media.type == "http_images"
    assert source.media.url_path == "image"
    assert source.media.limit == 1
    assert source.media.bild_herkunft == "quelle"
    assert source.media.limits.max_file_bytes == 10485760
    assert source.media.limits.max_entries == 4000
    assert source.media.limits.max_total_bytes == 209715200


def test_media_requires_bildrechte_other_than_keine(tmp_path: Path):
    # images without stated rights would be published without a licence
    path = tmp_path / "crawl.yml"
    path.write_text(
        HTTP_IMAGES_YML.replace(
            "bildrechte: urheberrecht-vorbehalten", "bildrechte: keine"
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="media needs bildrechte"):
        load_quelle_file(path)


def test_bildrechte_defaults_to_urheberrecht_vorbehalten(tmp_path: Path):
    path = tmp_path / "crawl.yml"
    path.write_text(
        HTTP_IMAGES_YML.replace("bildrechte: urheberrecht-vorbehalten\n", ""),
        encoding="utf-8",
    )
    source = load_quelle_file(path)
    assert source.bildrechte == "urheberrecht-vorbehalten"
    assert source.media is not None


def test_bildrechte_must_be_a_known_value():
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    raw["bildrechte"] = "urheberrecht-vorbehalen"
    assert validate_quelle(raw)


def test_http_images_rejects_zip_keys():
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    raw["media"]["url"] = "file:images.zip"
    assert validate_quelle(raw)


def test_zip_images_rejects_http_keys():
    raw = yaml.safe_load(GEOJSON_MEDIA_YML)
    raw["media"]["url_path"] = "image"
    assert validate_quelle(raw)


def test_http_images_requires_url_path_and_positive_limits():
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    del raw["media"]["url_path"]
    assert validate_quelle(raw)
    raw = yaml.safe_load(HTTP_IMAGES_YML)
    raw["media"]["limits"]["max_entries"] = 0
    assert validate_quelle(raw)


MANUELL = """
id: hand
name: Hand
organisation:
  name: Org
  website: https://example.org
adapter: manuell
url: https://example.org/
frequenz: monatlich
entitaet: treffpunkt
external_id: id
records:
  - id: one
    titel: One
mapping:
  titel: titel
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_loads_manuell_records(tmp_path: Path):
    path = tmp_path / "hand.yml"
    path.write_text(MANUELL, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.adapter == "manuell"
    assert source.records == ({"id": "one", "titel": "One"},)


def test_manuell_requires_records():
    raw = yaml.safe_load(MANUELL)
    del raw["records"]
    assert validate_quelle(raw)


def test_manuell_rejects_empty_records():
    raw = yaml.safe_load(MANUELL)
    raw["records"] = []
    assert validate_quelle(raw)


def test_non_manuell_forbids_records():
    raw = yaml.safe_load(MIN)
    raw["records"] = [{"id": "x"}]
    assert validate_quelle(raw)


def test_loads_crawl_listing_exclude(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(CRAWL + "\nexclude:\n  - input\n", encoding="utf-8")
    source = load_quelle_file(path)
    assert source.exclude == ("input",)


def test_non_crawl_forbids_listing_exclude():
    raw = yaml.safe_load(MIN)
    raw["exclude"] = ["input"]
    assert validate_quelle(raw)


STATIC_IMAGE_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.id
mapping:
  titel: properties.name
media:
  type: static_image
  file: assets/logo.png
  bild_herkunft: erlaubnis
lizenz: cc0
bildrechte: urheberrecht-vorbehalten
aktiv: true
"""

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _write_static_source(tmp_path: Path, yml: str, body: bytes | None) -> Path:
    path = tmp_path / "places.yml"
    path.write_text(yml, encoding="utf-8")
    if body is not None:
        asset = tmp_path / "assets"
        asset.mkdir()
        (asset / "logo.png").write_bytes(body)
    return path


def test_loads_a_static_image_next_to_the_source(tmp_path: Path):
    from chreisplus.register.models import StaticImageMediaConfig

    path = _write_static_source(tmp_path, STATIC_IMAGE_YML, PNG_MAGIC + b"logo")
    source = load_quelle_file(path)

    assert isinstance(source.media, StaticImageMediaConfig)
    assert source.media.type == "static_image"
    assert source.media.file == str((tmp_path / "assets" / "logo.png").resolve())
    assert source.media.bild_herkunft == "erlaubnis"


@pytest.mark.parametrize(
    ("yml_file", "body", "message"),
    [
        ("../logo.png", PNG_MAGIC, r"\.\."),
        ("/tmp/logo.png", PNG_MAGIC, "relative"),
        ("assets/logo.png", None, "not found"),
        ("assets/logo.png", b"not-a-png", "PNG"),
        ("assets/logo.jpg", PNG_MAGIC + b"logo", r"\.png"),
    ],
)
def test_static_image_rejects_an_unsafe_or_unreadable_file(
    tmp_path: Path, yml_file: str, body: bytes | None, message: str
):
    yml = STATIC_IMAGE_YML.replace("assets/logo.png", yml_file)
    path = _write_static_source(
        tmp_path, yml, body if yml_file.startswith("assets/") else None
    )
    if yml_file == "../logo.png":
        (tmp_path.parent / "logo.png").write_bytes(PNG_MAGIC)
    if yml_file == "assets/logo.jpg":
        (tmp_path / "assets" / "logo.png").rename(tmp_path / "assets" / "logo.jpg")
    with pytest.raises(ValueError, match=message):
        load_quelle_file(path)


def test_static_image_rejects_a_symlink_outside_the_source_directory(tmp_path: Path):
    outside = tmp_path.parent / "outside-logo.png"
    outside.write_bytes(PNG_MAGIC)
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "logo.png").symlink_to(outside)
    path = tmp_path / "places.yml"
    path.write_text(STATIC_IMAGE_YML, encoding="utf-8")
    with pytest.raises(ValueError, match="stay inside the source directory"):
        load_quelle_file(path)


def test_static_image_rejects_a_directory(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(STATIC_IMAGE_YML, encoding="utf-8")
    (tmp_path / "assets" / "logo.png").mkdir(parents=True)
    with pytest.raises(ValueError, match="not found or not a PNG"):
        load_quelle_file(path)


FOTOS_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.poi_id
mapping:
  titel: properties.name
fotos:
  herkunft: erlaubnis
  lizenz: cc-by-sa-4.0
  urheber: "Urban Equipe, 2026"
  quelle_url: https://urban-equipe.ch
  dateien:
    pa046: assets/park.jpeg
lizenz: cc0
bildrechte: keine
aktiv: true
"""

JPEG_MAGIC = b"\xff\xd8\xff\xe0jpeg"


def test_loads_fotos_next_to_the_source(tmp_path: Path):
    from chreisplus.register.models import LocalFotos

    path = tmp_path / "places.yml"
    path.write_text(FOTOS_YML, encoding="utf-8")
    (tmp_path / "assets").mkdir()
    jpeg = tmp_path / "assets" / "park.jpeg"
    jpeg.write_bytes(JPEG_MAGIC)

    source = load_quelle_file(path)

    assert isinstance(source.fotos, LocalFotos)
    assert source.fotos.herkunft == "erlaubnis"
    assert source.fotos.lizenz == "cc-by-sa-4.0"
    assert source.fotos.urheber == "Urban Equipe, 2026"
    assert source.fotos.quelle_url == "https://urban-equipe.ch"
    assert source.fotos.dateien == {"pa046": str(jpeg.resolve())}


def test_fotos_file_can_carry_its_own_credit(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(
        FOTOS_YML.replace(
            "    pa046: assets/park.jpeg",
            """\
    pa046: assets/park.jpeg
    pa041:
      datei: assets/utoquai.jpg
      urheber: "Baugeschichtliches Archiv, Haller Juliet, 2024"
      quelle_url: https://baz.e-pics.ethz.ch/#detail-asset=db42e898-05e0-4f54-ae04-a41833a0984b
""",
        ),
        encoding="utf-8",
    )
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "park.jpeg").write_bytes(JPEG_MAGIC)
    utoquai = tmp_path / "assets" / "utoquai.jpg"
    utoquai.write_bytes(JPEG_MAGIC)

    source = load_quelle_file(path)

    assert source.fotos.dateien["pa046"].endswith("park.jpeg")
    assert source.fotos.dateien["pa041"] == str(utoquai.resolve())
    assert "pa046" not in source.fotos.nachweise
    assert source.fotos.nachweise["pa041"] == (
        "Baugeschichtliches Archiv, Haller Juliet, 2024",
        "https://baz.e-pics.ethz.ch/#detail-asset=db42e898-05e0-4f54-ae04-a41833a0984b",
    )


def test_fotos_rejects_missing_or_non_http_quelle_url(tmp_path: Path):
    path = tmp_path / "places.yml"
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "park.jpeg").write_bytes(JPEG_MAGIC)
    broken = FOTOS_YML.replace(
        "quelle_url: https://urban-equipe.ch",
        "quelle_url: /not-a-url",
    )
    path.write_text(broken, encoding="utf-8")
    with pytest.raises(ValueError, match="quelle_url"):
        load_quelle_file(path)


def test_fotos_nfd_path_finds_nfc_file(tmp_path: Path):
    import unicodedata

    nfc = unicodedata.normalize("NFC", "park_höngg.jpeg")
    nfd = unicodedata.normalize("NFD", "park_höngg.jpeg")
    path = tmp_path / "places.yml"
    path.write_text(
        FOTOS_YML.replace("assets/park.jpeg", f"assets/{nfd}"), encoding="utf-8"
    )
    (tmp_path / "assets").mkdir()
    jpeg = tmp_path / "assets" / nfc
    jpeg.write_bytes(JPEG_MAGIC)

    source = load_quelle_file(path)

    assert Path(source.fotos.dateien["pa046"]).read_bytes() == JPEG_MAGIC


def test_fotos_rejects_a_missing_or_non_image_file(tmp_path: Path):
    path = tmp_path / "places.yml"
    path.write_text(FOTOS_YML, encoding="utf-8")
    (tmp_path / "assets").mkdir()
    with pytest.raises(ValueError, match="not found"):
        load_quelle_file(path)
    (tmp_path / "assets" / "park.jpeg").write_bytes(b"not-an-image")
    with pytest.raises(ValueError, match="JPEG, PNG or WebP"):
        load_quelle_file(path)
