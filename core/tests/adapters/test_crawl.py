from datetime import date
from pathlib import Path

import pytest

from chreisplus.adapters.crawl import (
    FollowPrior,
    _extract_page,
    fill_down,
    listing_fingerprint,
    skip_records,
    split_termine,
)
from chreisplus.adapters.files import get_payload as real_get_payload
from chreisplus.adapters.registry import fetch, fetch_batch
from chreisplus.register.models import (
    CrawlEnrichment,
    CrawlFollow,
    SkipRecords,
    Source,
    SplitTermine,
)

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _src(**kwargs) -> Source:
    base = {
        "id": "prog",
        "name": "Prog",
        "organisation": {"name": "Org", "website": "https://example.org"},
        "adapter": "crawl",
        "url": "file:programm.html",
        "frequenz": "woechentlich",
        "entitaet": "aktivitaet",
        "external_id_path": "url",
        "mapping": {"titel": "title"},
        "kategorien_mapping": None,
        "defaults": None,
        "lizenz": "cc0",
        "bildrechte": "keine",
        "aktiv": True,
        "item_selector": "article.grid-item",
        "selectors": {
            "title": "h2",
            "url": "a::attr(href)",
            "start": "time::attr(datetime)",
            "missing": ".nope",
        },
        "pagination": None,
        **kwargs,
    }
    return Source(**base)


def _enriched_src(
    *,
    required: bool = True,
    external_id_path: str = "url",
) -> Source:
    selectors = {
        "title": "h2",
        "url": "::attr(data-link)",
        "address": ".address",
        "lat": ".lat",
    }
    if external_id_path != "url":
        selectors["identity"] = "::attr(data-identity)"
    return _src(
        url="file:primary.html",
        external_id_path=external_id_path,
        selectors=selectors,
        enrichments=(
            CrawlEnrichment(
                url="file:map.html",
                item_selector=".marker",
                selectors={
                    "url": "::attr(data-link)",
                    "lat": "::attr(data-lat)",
                    "lon": "::attr(data-lon)",
                },
                primary_key="url",
                enrichment_key="url",
                fields=("lat", "lon"),
                required=required,
            ),
        ),
    )


SIBLING_ARTICLE = (
    "<article class='grid-item' data-link='https://example.org/gz-z/'>"
    "<h2>GZ Z</h2><span class='address'>Z-Strasse 9</span></article>"
)
SIBLING_MARKER = (
    "<div class='marker' data-link='https://example.org/gz-z/' "
    "data-lat='47.41' data-lon='8.51'></div>"
)


def _write_enrichment_pages(
    tmp_path: Path,
    *,
    primary_identity: str | None = None,
    primary_lat: str | None = None,
    matched_sibling: bool = False,
    map_rows: str,
) -> None:
    identity = (
        f" data-identity='{primary_identity}'" if primary_identity is not None else ""
    )
    lat = f"<span class='lat'>{primary_lat}</span>" if primary_lat is not None else ""
    (tmp_path / "primary.html").write_text(
        "<article class='grid-item' data-link='https://example.org/gz-a/'"
        f"{identity}>"
        "<h2>GZ A</h2><span class='address'>A-Strasse 1</span>"
        f"{lat}</article>"
        f"{SIBLING_ARTICLE if matched_sibling else ''}",
        encoding="utf-8",
    )
    (tmp_path / "map.html").write_text(
        map_rows + (SIBLING_MARKER if matched_sibling else ""),
        encoding="utf-8",
    )


def test_exact_enrichment_join_fills_configured_fields(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-a/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    batch = fetch_batch(_enriched_src(), tmp_path)

    assert batch.records == [
        {
            "title": "GZ A",
            "url": "https://example.org/gz-a/",
            "address": "A-Strasse 1",
            "lat": "47.40",
            "lon": "8.50",
        }
    ]
    assert batch.issues == []


def test_exact_enrichment_join_reports_missing_match(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        matched_sibling=True,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-b/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    missing = fetch_batch(_enriched_src(), tmp_path)

    assert missing.records[0]["lat"] is None
    assert [
        (issue.kind, issue.severity, issue.external_id) for issue in missing.issues
    ] == [
        ("enrichment_missing", "warn", "prog:https://example.org/gz-a/"),
    ]


def test_enrichment_issue_uses_external_identity_instead_of_join_key(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        primary_identity="entity-a",
        matched_sibling=True,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-b/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    missing = fetch_batch(
        _enriched_src(external_id_path="identity"),
        tmp_path,
    )

    assert missing.issues[0].external_id == "prog:entity-a"


def test_enrichment_issue_without_external_identity_does_not_use_join_key(
    tmp_path: Path,
):
    _write_enrichment_pages(
        tmp_path,
        matched_sibling=True,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-b/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    missing = fetch_batch(
        _enriched_src(external_id_path="identity"),
        tmp_path,
    )

    assert missing.issues[0].external_id is None


def test_exact_enrichment_join_reports_ambiguous_match(tmp_path: Path):
    marker = (
        "<div class='marker' data-link='https://example.org/gz-a/' "
        "data-lat='47.40' data-lon='8.50'></div>"
    )
    _write_enrichment_pages(tmp_path, map_rows=marker + marker)

    ambiguous = fetch_batch(_enriched_src(), tmp_path)

    assert [
        (issue.kind, issue.severity, issue.external_id) for issue in ambiguous.issues
    ] == [
        ("enrichment_ambiguous", "warn", "prog:https://example.org/gz-a/"),
    ]


def test_exact_enrichment_join_keeps_primary_value_on_conflict(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        primary_lat="47.41",
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-a/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    conflict = fetch_batch(_enriched_src(), tmp_path)

    assert conflict.records[0]["lat"] == "47.41"
    assert [
        (issue.kind, issue.severity, issue.external_id) for issue in conflict.issues
    ] == [
        ("enrichment_conflict", "warn", "prog:https://example.org/gz-a/"),
    ]


def test_required_enrichment_rejects_zero_selected_rows(tmp_path: Path):
    _write_enrichment_pages(tmp_path, map_rows="<div class='other'></div>")

    with pytest.raises(ValueError, match="required enrichment extracted zero records"):
        fetch_batch(_enriched_src(), tmp_path)


def test_required_enrichment_rejects_rows_without_usable_join_key(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        map_rows="<div class='marker' data-lat='47.40' data-lon='8.50'></div>",
    )

    with pytest.raises(
        ValueError, match="required enrichment extracted zero usable join keys"
    ):
        fetch_batch(_enriched_src(), tmp_path)


def test_required_enrichment_rejects_zero_primary_matches(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-b/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    with pytest.raises(
        ValueError, match="required enrichment matched zero primary records"
    ):
        fetch_batch(_enriched_src(), tmp_path)


def test_required_enrichment_tolerates_partial_join_miss(tmp_path: Path):
    _write_enrichment_pages(tmp_path, matched_sibling=True, map_rows="")

    batch = fetch_batch(_enriched_src(), tmp_path)

    assert [record["lat"] for record in batch.records] == [None, "47.41"]
    assert [issue.kind for issue in batch.issues] == ["enrichment_missing"]


def test_optional_enrichment_tolerates_zero_primary_matches(tmp_path: Path):
    _write_enrichment_pages(
        tmp_path,
        map_rows=(
            "<div class='marker' data-link='https://example.org/gz-b/' "
            "data-lat='47.40' data-lon='8.50'></div>"
        ),
    )

    batch = fetch_batch(_enriched_src(required=False), tmp_path)

    assert batch.records[0]["lat"] is None
    assert [issue.kind for issue in batch.issues] == ["enrichment_missing"]


def test_extracts_two_items_from_fixture():
    rows = fetch(_src(), FIXTURES)
    assert [r["title"] for r in rows] == ["Open Ping-Pong", "Workshop"]
    assert rows[0]["url"] == "https://example.org/events/ping"
    assert rows[0]["start"] == "2026-08-12T18:00:00+02:00"
    assert rows[0]["missing"] is None


def test_first_match_only(tmp_path: Path):
    html = b"<article class='grid-item'><h2>A</h2><h2>B</h2></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"title": "h2"})
    rows = fetch(src, tmp_path)
    assert rows == [{"title": "A"}]


def test_self_attr_on_item_node(tmp_path: Path):
    html = (
        b"<article class='grid-item' data-link='https://example.org/a/'>"
        b"<h2>A</h2></article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(
        url="file:one.html",
        selectors={"url": "::attr(data-link)", "title": "h2"},
    )
    rows = fetch(src, tmp_path)
    assert rows == [{"url": "https://example.org/a/", "title": "A"}]


def test_wordpress_ajax_file_json_fixture(tmp_path: Path):
    content = (
        "<article class='grid-item' data-link='https://example.org/gz-x/angebote/a/'>"
        "<h2 class='entry-title'>Alpha</h2>"
        "<div class='location'>GZ X</div>"
        "</article>"
        "<article class='grid-item' data-link='https://example.org/gz-x/angebote/b/'>"
        "<h2 class='entry-title'>Beta</h2>"
        "<div class='location'>GZ X</div>"
        "</article>"
    )
    payload = {
        "status": 200,
        "found": 2,
        "num_all_pages": 1,
        "content": content,
    }
    import json

    (tmp_path / "listing.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _src(
        url="file:listing.json",
        selectors={
            "title": ".entry-title",
            "url": "::attr(data-link)",
            "location": ".location",
        },
        pagination={
            "wordpress_ajax": {
                "action": "more_post_ajax",
                "type": "angebote",
                "qty": 2000,
            }
        },
    )
    rows = fetch(src, tmp_path)
    assert [r["title"] for r in rows] == ["Alpha", "Beta"]
    assert rows[0]["url"] == "https://example.org/gz-x/angebote/a/"


def test_wordpress_ajax_missing_found_multi_page_raises(tmp_path: Path):
    import json

    payload = {
        "status": 200,
        "num_all_pages": 2,
        "content": "<article class='grid-item'><h2>Only</h2></article>",
    }
    (tmp_path / "listing.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _src(
        url="file:listing.json",
        selectors={"title": "h2"},
        pagination={"wordpress_ajax": {"action": "more_post_ajax", "type": "angebote"}},
    )
    with pytest.raises(ValueError, match="incomplete"):
        fetch(src, tmp_path)


def test_wordpress_ajax_incomplete_raises(tmp_path: Path):
    import json

    payload = {
        "status": 200,
        "found": 5,
        "num_all_pages": 1,
        "content": "<article class='grid-item'><h2>Only</h2></article>",
    }
    (tmp_path / "listing.json").write_text(json.dumps(payload), encoding="utf-8")
    src = _src(
        url="file:listing.json",
        selectors={"title": "h2"},
        pagination={"wordpress_ajax": {"action": "more_post_ajax", "type": "angebote"}},
    )
    with pytest.raises(ValueError, match="incomplete"):
        fetch(src, tmp_path)


def test_parse_ajax_posts_nonce():
    from chreisplus.adapters.crawl import parse_ajax_posts

    html = (
        b'<script>var ajax_posts = {"ajax_url":"https://example.org/wp/wp-admin/admin-ajax.php",'
        b'"nonce":"deadbeef"};</script>'
    )
    assert parse_ajax_posts(html) == (
        "https://example.org/wp/wp-admin/admin-ajax.php",
        "deadbeef",
    )


def test_relative_href_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = b"<article class='grid-item'><a href='/events/a'>x</a></article>"
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(url="http://example.org/list", selectors={"url": "a::attr(href)"})
    rows = fetch(src, tmp_path)
    assert rows[0]["url"] == "http://example.org/events/a"


def test_relative_data_link_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = (
        b"<article class='grid-item' data-link='/gz-oerlikon/angebote/spieltreff/'>"
        b"<h2>Spieltreff</h2></article>"
    )
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(
        url="https://gz-zh.ch/",
        selectors={"url": "::attr(data-link)", "title": "h2"},
    )
    rows = fetch(src, tmp_path)
    assert rows[0]["url"] == "https://gz-zh.ch/gz-oerlikon/angebote/spieltreff/"


def test_rel_next_concatenates(monkeypatch: pytest.MonkeyPatch):
    pages = {
        "http://example.org/p1": (
            b"<article class='grid-item'><h2>A</h2></article>"
            b"<link rel='next' href='http://example.org/p2'>"
        ),
        "http://example.org/p2": b"<article class='grid-item'><h2>B</h2></article>",
    }
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: pages[url],
    )
    src = _src(
        url="http://example.org/p1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    rows = fetch(src, Path("."))
    assert [r["title"] for r in rows] == ["A", "B"]


def test_url_template_skips_bare_source_url(monkeypatch: pytest.MonkeyPatch):
    seen: list[str] = []
    pages = {
        "file:programm.html?page=1": b"<article class='grid-item'><h2>A</h2></article>",
        "file:programm.html?page=2": b"<html></html>",
    }

    def fake(url, fixtures_dir, http=None):
        seen.append(url)
        return pages[url]

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", fake)
    src = _src(
        url="file:programm.html",
        selectors={"title": "h2"},
        pagination={"url_template": "{url}?page={n}", "start": 1},
    )
    rows = fetch(src, Path("."))
    assert [r["title"] for r in rows] == ["A"]
    assert seen == ["file:programm.html?page=1", "file:programm.html?page=2"]


def test_url_template_can_start_at_page_zero(monkeypatch: pytest.MonkeyPatch):
    seen: list[str] = []
    pages = {
        "file:jobs.html?page=0": b"<article class='grid-item'><h2>A</h2></article>",
        "file:jobs.html?page=1": b"<article class='grid-item'><h2>B</h2></article>",
        "file:jobs.html?page=2": b"<html></html>",
    }

    def fake(url, fixtures_dir, http=None):
        seen.append(url)
        return pages[url]

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", fake)
    src = _src(
        url="file:jobs.html",
        selectors={"title": "h2"},
        pagination={"url_template": "{url}?page={n}", "start": 0},
    )
    rows = fetch(src, Path("."))
    assert [r["title"] for r in rows] == ["A", "B"]
    assert seen[0] == "file:jobs.html?page=0"


def test_page_cap_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("chreisplus.adapters.crawl.MAX_PAGES", 2)
    pages = {
        "http://example.org/1": (
            b"<article class='grid-item'><h2>A</h2></article>"
            b"<a rel='next' href='http://example.org/2'>"
        ),
        "http://example.org/2": (
            b"<article class='grid-item'><h2>B</h2></article>"
            b"<a rel='next' href='http://example.org/3'>"
        ),
        "http://example.org/3": b"<article class='grid-item'><h2>C</h2></article>",
    }
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: pages[url],
    )
    src = _src(
        url="http://example.org/1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    with pytest.raises(ValueError, match="exceeded"):
        fetch(src, Path("."))


def test_pagination_cycle_raises(monkeypatch: pytest.MonkeyPatch):
    html = (
        b"<article class='grid-item'><h2>A</h2></article>"
        b"<a rel='next' href='http://example.org/1'>"
    )
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(
        url="http://example.org/1",
        selectors={"title": "h2"},
        pagination={"rel": "next"},
    )
    with pytest.raises(ValueError, match="cycle"):
        fetch(src, Path("."))


def test_html_suffix_returns_inner_markup(tmp_path: Path):
    html = (
        b"<article class='grid-item'><div class='partial'><p>gratis</p></div></article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial::html"})
    assert fetch(src, tmp_path) == [{"detail": "<p>gratis</p>"}]


def test_text_selector_still_collapses_inner_text(tmp_path: Path):
    html = (
        b"<article class='grid-item'><div class='partial'><p>gratis</p></div></article>"
    )
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial"})
    assert fetch(src, tmp_path) == [{"detail": "gratis"}]


def test_html_and_attr_suffix_together_raise(tmp_path: Path):
    html = b"<article class='grid-item'><div class='partial'></div></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(url="file:one.html", selectors={"detail": ".partial::html::attr(id)"})
    with pytest.raises(ValueError, match="invalid selector"):
        fetch(src, tmp_path)


def test_html_suffix_missing_node_is_none(tmp_path: Path):
    html = b"<article class='grid-item'><h2>A</h2></article>"
    (tmp_path / "one.html").write_bytes(html)
    src = _src(
        url="file:one.html", selectors={"detail": ".partial::html", "title": "h2"}
    )
    assert fetch(src, tmp_path) == [{"detail": None, "title": "A"}]


def _follow(
    *,
    required: bool = False,
    url_field: str = "url",
    exclude: tuple[str, ...] = (".social-bookmark-icons",),
) -> CrawlFollow:
    return CrawlFollow(
        url_field=url_field,
        selectors={"detail": ".partial::html"},
        exclude=exclude,
        required=required,
    )


def test_follow_selectors_hash_changes_when_image_selector_added():
    from chreisplus.adapters.crawl import follow_selectors_hash

    base = CrawlFollow(
        url_field="url",
        selectors={"detail": ".partial::html"},
        exclude=(".social-bookmark-icons",),
        required=False,
    )
    with_image = CrawlFollow(
        url_field="url",
        selectors={
            "detail": ".partial::html",
            "image": "img.lozad::attr(data-src)",
        },
        exclude=(".social-bookmark-icons",),
        required=False,
    )
    assert follow_selectors_hash(base) != follow_selectors_hash(with_image)
    assert follow_selectors_hash(base) == follow_selectors_hash(base)


def test_follow_fills_inner_html_and_drops_excluded_nodes(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'>"
        "<p>gratis</p>"
        "<div class='social-bookmark-icons'>Facebook</div>"
        "<p>Im Sprach-Café üben.</p>"
        "</div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert "<p>gratis</p>" in batch.records[0]["detail"]
    assert "Im Sprach-Café üben." in batch.records[0]["detail"]
    assert "Facebook" not in batch.records[0]["detail"]
    assert batch.issues == []


def test_follow_skips_get_when_fingerprint_matches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item neu' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "flags": "::attr(class)",
        },
        follow=_follow(),
    )
    first = fetch_batch(src, tmp_path)
    key = "prog:file:detail.html"
    fingerprint = listing_fingerprint(first.records[0], ("detail",))
    seen: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        seen.append(url)
        return real_get_payload(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", wrapped)
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={key: FollowPrior(fingerprint=fingerprint, followed=True)},
    )
    assert "file:detail.html" not in seen
    assert key in batch.skipped_follow
    assert batch.records[0]["detail"] is None
    assert batch.issues == []


def test_follow_gets_when_class_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item abgesagt' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>cancelled</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "flags": "::attr(class)",
        },
        follow=_follow(),
    )
    seen: list[str] = []

    def wrapped(url, fixtures_dir, http=None):
        seen.append(url)
        return real_get_payload(url, fixtures_dir, http)

    monkeypatch.setattr("chreisplus.adapters.crawl.get_payload", wrapped)
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={
            "prog:file:detail.html": FollowPrior(fingerprint="stale", followed=True)
        },
    )
    assert "file:detail.html" in seen
    assert "prog:file:detail.html" in batch.followed_ok
    assert "cancelled" in batch.records[0]["detail"]


def test_follow_gets_when_not_followed(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    listing = fetch_batch(src, tmp_path)
    fingerprint = listing_fingerprint(listing.records[0], ("detail",))
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={
            "prog:file:detail.html": FollowPrior(
                fingerprint=fingerprint, followed=False
            )
        },
    )
    assert "gratis" in batch.records[0]["detail"]
    assert batch.skipped_follow == ()


def test_required_follow_all_skipped_stays_ok(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    first = fetch_batch(src, tmp_path)
    key = "prog:file:detail.html"
    fingerprint = listing_fingerprint(first.records[0], ("detail",))
    (tmp_path / "detail.html").unlink()
    batch = fetch_batch(
        src,
        tmp_path,
        follow_prior={key: FollowPrior(fingerprint=fingerprint, followed=True)},
    )
    assert batch.skipped_follow == (key,)
    assert batch.issues == []


def test_follow_missing_url_warns(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item'><h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["detail"] is None
    assert [issue.kind for issue in batch.issues] == ["follow_missing"]
    assert batch.issues[0].external_id is None
    assert batch.issues[0].fields == ("detail",)
    assert batch.issues[0].message == "no follow url on the primary record"


def test_follow_failed_fetch_warns_and_keeps_listing_fields(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert batch.records[0]["detail"] is None
    assert [issue.kind for issue in batch.issues] == ["follow_failed"]
    assert batch.issues[0].external_id == "prog:file:missing.html"
    assert batch.issues[0].message == "follow page could not be fetched"
    assert "prog:file:missing.html" not in batch.followed_ok


def test_required_follow_with_zero_successful_fetches_raises(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    with pytest.raises(ValueError, match="required follow fetched zero pages"):
        fetch_batch(src, tmp_path)


def test_optional_follow_with_zero_successful_fetches_stays_ok(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:missing.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=False),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["title"] == "Yoga"
    assert [issue.kind for issue in batch.issues] == ["follow_failed"]


def test_follow_conflict_keeps_primary_value(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2><div class='detail'>listing</div></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<div class='partial'><p>detail-page</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={
            "title": "h2",
            "url": "::attr(data-link)",
            "detail": ".detail",
        },
        follow=_follow(),
    )
    batch = fetch_batch(src, tmp_path)
    assert batch.records[0]["detail"] == "listing"
    assert [issue.kind for issue in batch.issues] == ["follow_conflict"]
    assert batch.issues[0].message == "follow values conflict with the primary record"


def test_required_follow_does_not_fail_when_no_record_has_url(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item'><h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=_follow(required=True),
    )
    batch = fetch_batch(src, tmp_path)
    assert [issue.kind for issue in batch.issues] == ["follow_missing"]


def test_relative_data_src_resolved(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    html = (
        b"<article class='grid-item'>"
        b"<img class='lozad' data-src='/app/uploads/a-1190x1190.jpg'>"
        b"</article>"
    )
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    src = _src(
        url="https://gz-zh.ch/gz-heuried/angebote/x/",
        selectors={"image": "img.lozad::attr(data-src)"},
    )
    rows = fetch(src, tmp_path)
    assert rows[0]["image"] == "https://gz-zh.ch/app/uploads/a-1190x1190.jpg"


def test_empty_data_src_is_missing_not_page_url(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    html = b"<article class='grid-item'><img class='lozad' data-src=' '></article>"
    monkeypatch.setattr(
        "chreisplus.adapters.crawl.get_payload",
        lambda url, fixtures_dir, http=None: html,
    )
    page = "https://gz-zh.ch/gz-heuried/angebote/x/"
    src = _src(
        url=page,
        selectors={"image": "img.lozad::attr(data-src)"},
    )
    rows = fetch(src, tmp_path)
    assert rows[0]["image"] is None


def test_nested_file_data_src_not_urljoined(tmp_path: Path):
    subdir = tmp_path / "subdir"
    subdir.mkdir()
    (subdir / "page.html").write_text(
        "<article class='grid-item'>"
        "<img class='lozad' data-src='file:subdir/a.jpg'>"
        "</article>",
        encoding="utf-8",
    )
    src = _src(
        url="file:subdir/page.html",
        selectors={"image": "img.lozad::attr(data-src)"},
    )
    rows = fetch(src, tmp_path)
    assert rows[0]["image"] == "file:subdir/a.jpg"


def test_follow_extracts_lozad_image_not_logo(tmp_path: Path):
    (tmp_path / "listing.html").write_text(
        "<article class='grid-item' data-link='file:detail.html'>"
        "<h2>Yoga</h2></article>",
        encoding="utf-8",
    )
    (tmp_path / "detail.html").write_text(
        "<img class='img-fluid' src='https://gz-zh.ch/logo.svg' alt='logo'>"
        "<img class='img-fluid w-100 lozad' src='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' "
        "data-src='/app/uploads/yoga-1190x1190.jpg'>"
        "<div class='partial'><p>gratis</p></div>",
        encoding="utf-8",
    )
    src = _src(
        url="file:listing.html",
        selectors={"title": "h2", "url": "::attr(data-link)"},
        follow=CrawlFollow(
            url_field="url",
            selectors={
                "detail": ".partial::html",
                "image": "img.lozad::attr(data-src)",
            },
            exclude=(".social-bookmark-icons",),
            required=False,
        ),
    )
    batch = fetch_batch(src, tmp_path)
    from urllib.parse import urljoin

    assert batch.records[0]["image"] == urljoin(
        "file:detail.html", "/app/uploads/yoga-1190x1190.jpg"
    )
    assert "logo.svg" not in (batch.records[0]["image"] or "")
    assert batch.records[0]["detail"] is not None


def test_listing_exclude_strips_copiar_input(tmp_path: Path):
    html = (
        "<div id='521' style='border: 1px solid #000'>"
        "<h3>Open Mic (<input type='button' value='Copiar enlace'>)</h3>"
        "<p><b>01.10.2026 19:00</b></p>"
        "</div>"
    )
    page = tmp_path / "agenda.html"
    page.write_text(html, encoding="utf-8")
    source = _src(
        url="file:agenda.html",
        item_selector="div[id]",
        exclude=("input",),
        selectors={"title": "h3", "heading_html": "h3::html", "id": "::attr(id)"},
    )
    rows = fetch(source, tmp_path)
    assert rows == [
        {"id": "521", "title": "Open Mic ()", "heading_html": "Open Mic ()"}
    ]
    assert "Copiar" not in rows[0]["title"]
    assert "Copiar" not in (rows[0]["heading_html"] or "")
    assert "<input" not in (rows[0]["heading_html"] or "").lower()


def test_utf8_body_wins_over_declared_latin1():
    html = (
        b"<meta http-equiv='content-type' content='text/html; charset=iso-8859-1'>"
        b"\x9f<b>DO 19. Nov. 19\xe2\x80\x9321 F\xc3\xbchrung</b>"
    )
    rows = _extract_page(
        html,
        "b",
        {"karte_datum": "::html"},
        page_url="https://example.org/",
    )
    assert rows == [{"karte_datum": "DO 19. Nov. 19–21 Führung"}]


def test_plus_root_appends_the_page_heading():
    html = b"<h1>Agenda 2026</h1><ul><li>Do, 5.3. <b>Info-Podium</b></li></ul>"
    rows = _extract_page(
        html,
        "li",
        {"karte_datum": "::plus-root(h1)", "title": "b"},
        page_url="https://8008.ch/",
    )
    assert rows == [
        {"karte_datum": "Do, 5.3. Info-Podium Agenda 2026", "title": "Info-Podium"}
    ]


def test_following_image_skips_link_bold_and_stops_at_next_date():
    html = (
        b"<div>"
        b"<b>SA 31. Okt. 10 Uhr | Tierheim</b><br>"
        b"<b><a href='mailto:a@b.ch'>Anmeldung</a></b>"
        b"<img src='Bilder/tier.jpg'>"
        b"<b>FR 13. Nov. 18.15 Uhr | Umzug</b>"
        b"<img src='Bilder/umzug.jpg'>"
        b"</div>"
    )
    rows = _extract_page(
        html,
        "b:not(:has(a))",
        {"title": "::html", "image": "img::following(src)"},
        page_url="https://www.zuerich-fluntern.ch/index.php?nav=3",
    )
    assert [row["image"] for row in rows] == [
        "https://www.zuerich-fluntern.ch/Bilder/tier.jpg",
        "https://www.zuerich-fluntern.ch/Bilder/umzug.jpg",
    ]


def test_preceding_image_uses_the_previous_card_not_the_one_before():
    html = (
        b"<div id='list'>"
        b"<div class='wixui-image'><img src='https://example.org/a.jpg'></div>"
        b"<div class='wixui-rich-text'><b>Fest 21. Mai 2026</b></div>"
        b"<div class='wixui-image'><img src='https://example.org/b.jpg'></div>"
        b"<div class='wixui-rich-text'><b>Markt 5. Juni 2027</b></div>"
        b"</div>"
    )
    rows = _extract_page(
        html,
        "#list div.wixui-rich-text",
        {"title": "b", "image": "img::preceding(src)"},
        page_url="https://example.org/events",
    )
    assert [row["image"] for row in rows] == [
        "https://example.org/a.jpg",
        "https://example.org/b.jpg",
    ]


def test_labeled_picks_the_line_by_label_not_position():
    html = (
        b"<article><div id='data'>"
        b"<div class='line'><strong>Datum:</strong> 29. November 2026</div>"
        b"<div class='line'><strong>Ort:</strong> Letzistrasse 2, 8006 Z\xc3\xbcrich</div>"
        b"</div></article>"
        b"<article><div id='data'>"
        b"<div class='line'><strong>Datum:</strong> 04. Dezember 2026</div>"
        b"<div class='line'><strong>Zeit:</strong> 08:30 \xe2\x80\x94 19:00 Uhr</div>"
        b"<div class='line'><strong>Ort:</strong> Rigiplatz</div>"
        b"</div></article>"
    )
    rows = _extract_page(
        html,
        "article",
        {"zeit": ".line::labeled(Zeit:)", "ort": ".line::labeled(Ort:)"},
        page_url="https://www.qvo.ch/agenda/",
    )
    assert rows == [
        {"zeit": None, "ort": "Letzistrasse 2, 8006 Zürich"},
        {"zeit": "08:30 — 19:00 Uhr", "ort": "Rigiplatz"},
    ]


def test_style_url_reads_the_first_css_url():
    html = (
        b"<main>"
        b"<div class='hero' style=\"--hero:url(https://www.qvo.ch/up/glauser-2560.jpg);"
        b'--hero-mobile:url(https://www.qvo.ch/up/glauser-1280.jpg)"></div>'
        b"</main>"
        b"<main><div class='hero' style=\"background-image: url('/up/rel.jpg')\"></div></main>"
        b"<main><div class='hero' style='color: red'></div></main>"
    )
    rows = _extract_page(
        html,
        "main",
        {"image": ".hero::style-url"},
        page_url="https://www.qvo.ch/agenda/x/",
    )
    assert [row["image"] for row in rows] == [
        "https://www.qvo.ch/up/glauser-2560.jpg",
        "https://www.qvo.ch/up/rel.jpg",
        None,
    ]


def test_labeled_and_style_url_suffix_together_raise():
    with pytest.raises(ValueError):
        _extract_page(
            b"<p>x</p>",
            "p",
            {"bad": "p::labeled(Zeit:)::style-url"},
            page_url="https://example.org/",
        )


def test_labeled_reads_the_value_from_the_following_sibling():
    html = (
        b"<article><div class='ev_detail'>"
        b"<label class='info'>Zeit: </label><div class='ev_info'>11:00</div>"
        b"<label class='info'>Location: </label><div class='ev_info'>"
        b"<a href='https://example.org'>Kirche Glaubten</a></div>"
        b"<label class='info'>Adresse: </label>"
        b"<div class='ev_info'>Riedenhaldenstrasse 1<br /> 8046 Z\xc3\xbcrich</div>"
        b"<div class='event_teaser'><p>Adventskonzert</p></div>"
        b"</div></article>"
        b"<article><div class='ev_detail'>"
        b"<label class='info'>Zeit: </label><div class='ev_info'>14:30</div>"
        b"</div></article>"
    )
    rows = _extract_page(
        html,
        "article",
        {
            "location": "label::labeled(Location:)",
            "adresse": "label::labeled(Adresse:)",
        },
        page_url="https://portal.zh-affoltern.ch/",
    )
    assert rows == [
        {
            "location": "Kirche Glaubten",
            "adresse": "Riedenhaldenstrasse 1, 8046 Zürich",
        },
        {"location": None, "adresse": None},
    ]


def test_labeled_sibling_value_joins_a_run_of_same_elements():
    html = (
        b"<aside>"
        b"<div class='row'><div><strong>\n Lokal\n </strong>"
        b"<span>Hauserstiftung</span></div></div>"
        b"<div class='row'><div><strong>Adresse</strong>"
        b"<span>Hohenklingenstrasse 40</span>\n<span>\n 8049 Z\xc3\xbcrich\n</span>"
        b"</div></div>"
        b"</aside>"
    )
    rows = _extract_page(
        html,
        "aside",
        {
            "lokal": ".row strong::labeled(Lokal)",
            "adresse": ".row strong::labeled(Adresse)",
        },
        page_url="https://www.zuerich-hoengg.ch/",
    )
    assert rows == [
        {
            "lokal": "Hauserstiftung",
            "adresse": "Hohenklingenstrasse 40, 8049 Zürich",
        }
    ]


def test_labeled_sibling_value_stops_at_a_different_element():
    html = (
        b"<div class='text'><p>Lesung</p><span class='small'>Ort</span>"
        b"<p>Altstadthaus<br>Obmannamtsgasse 15<br>8001 Z\xc3\xbcrich</p>"
        b"<ul><li><a href='#'>In Google Maps \xc3\xb6ffnen</a></li></ul></div>"
    )
    rows = _extract_page(
        html,
        "div.text",
        {"ort": "span.small::labeled(Ort)"},
        page_url="https://www.zuerich1.ch/agenda",
    )
    assert rows == [{"ort": "Altstadthaus, Obmannamtsgasse 15, 8001 Zürich"}]


def test_html_except_drops_matching_parts_and_keeps_them_for_other_fields():
    html = (
        b"<div class='item'><div class='text'>"
        b"<div class='image'><img src='a.jpg'></div>"
        b"<p>Erster Absatz</p> <p>Zweiter<br>Absatz</p>"
        b"<span class='small'>Ort</span><p>Altstadthaus</p>"
        b"<ul class='meta'><li>Google Maps</li></ul>"
        b"</div></div>"
    )
    rows = _extract_page(
        html,
        "div.item",
        {
            "detail": ".text::html-except(.image, span.small, span.small + p, ul)",
            "ort": ".text span.small::labeled(Ort)",
        },
        page_url="https://www.zuerich1.ch/agenda",
    )
    assert rows == [
        {
            "detail": "<p>Erster Absatz</p> <p>Zweiter<br>Absatz</p>",
            "ort": "Altstadthaus",
        }
    ]


def test_html_except_missing_node_is_none():
    rows = _extract_page(
        b"<div class='item'><p>x</p></div>",
        "div.item",
        {"detail": ".text::html-except(ul)"},
        page_url="https://example.org/",
    )
    assert rows == [{"detail": None}]


def test_html_except_and_labeled_suffix_together_raise():
    with pytest.raises(ValueError):
        _extract_page(
            b"<p>x</p>",
            "p",
            {"bad": "p::html-except(ul)::labeled(Ort)"},
            page_url="https://example.org/",
        )


def _datum_src() -> Source:
    return _src(
        url="file:agenda.html",
        item_selector="li",
        external_id_path="line",
        selectors={"line": "::html"},
        enrichments=(
            CrawlEnrichment(
                url="file:details.html",
                item_selector="p",
                selectors={"datum": "strong", "zeit": "strong"},
                primary_key="line",
                enrichment_key="datum",
                fields=("zeit",),
                required=False,
                join_by="datum",
            ),
        ),
    )


def _write_datum_pages(tmp_path: Path, listing: str, details: str) -> None:
    (tmp_path / "agenda.html").write_text(listing, encoding="utf-8")
    (tmp_path / "details.html").write_text(details, encoding="utf-8")


def test_datum_join_matches_differently_spelled_dates(tmp_path: Path):
    _write_datum_pages(
        tmp_path,
        "<ul><li>Mi, 24.6.2026 Seidenindustrie</li><li>Fr, 3.7.2026 Fest</li></ul>",
        "<p><strong>Mittwoch, 24. Juni 2026, 18.00 – 20.00 Uhr</strong></p>"
        "<p><strong>Nicht datiert</strong></p>",
    )
    batch = fetch_batch(_datum_src(), tmp_path)

    zeiten = {row["line"]: row.get("zeit") for row in batch.records}
    assert zeiten == {
        "Mi, 24.6.2026 Seidenindustrie": "Mittwoch, 24. Juni 2026, 18.00 – 20.00 Uhr",
        "Fr, 3.7.2026 Fest": None,
    }
    # An entry the dated page doesn't detail is expected, not a warning.
    assert batch.issues == []


def test_datum_join_ignores_a_paragraph_from_another_year(tmp_path: Path):
    _write_datum_pages(
        tmp_path,
        "<ul><li>So, 16.6.2026 Konzert</li></ul>",
        "<p><strong>Sonntag, 16. Juni 2024, 11:00 Uhr</strong></p>",
    )
    batch = fetch_batch(_datum_src(), tmp_path)

    assert batch.records[0].get("zeit") is None


def test_datum_join_accepts_a_paragraph_without_a_year(tmp_path: Path):
    _write_datum_pages(
        tmp_path,
        "<ul><li>So, 21.6.2026 Konzert</li></ul>",
        "<p><strong>So, 21. Juni, 11.00 Uhr</strong></p>",
    )
    batch = fetch_batch(_datum_src(), tmp_path)

    assert batch.records[0]["zeit"] == "So, 21. Juni, 11.00 Uhr"


def test_datum_join_leaves_two_entries_on_one_day_alone(tmp_path: Path):
    _write_datum_pages(
        tmp_path,
        "<ul><li>Sa, 16.5.2026 Exkursion</li><li>Sa, 16.5.2026 Mühlentag</li></ul>",
        "<p><strong>Samstag, 16. Mai 2026, 12.30 – 17.00 Uhr</strong></p>",
    )
    batch = fetch_batch(_datum_src(), tmp_path)

    assert [row.get("zeit") for row in batch.records] == [None, None]


ROWS = (
    "<div class='row'><h2>Freitag 11.12.2026 - Apéro</h2></div>"
    "<div class='row'><div class='text'><p>Am 11. Dezember<br>Zeit: 16 Uhr</p></div></div>"
    "<div class='row'><h2>Freitag 05.02.2027 - Konzert</h2></div>"
)


def test_next_reads_the_row_after_the_item():
    rows = _extract_page(
        ROWS.encode(),
        ".row:has(h2)",
        {
            "title": "h2",
            "text": "::next(.text)",
            "html": "::next-html(.text)",
        },
        page_url="https://example.org/",
    )

    # like any plain selector, <br> joins without a space; ::next-html keeps it
    assert rows[0]["text"] == "Am 11. DezemberZeit: 16 Uhr"
    assert rows[0]["html"] == "<p>Am 11. Dezember<br>Zeit: 16 Uhr</p>"
    # the last heading has no row after it
    assert rows[1]["text"] is None


def test_next_attr_reads_an_attribute_in_the_row_after_the_item():
    rows = _extract_page(
        (
            "<div class='row'><h2>Freitag 11.12.2026 - Apéro</h2></div>"
            "<div class='row'><div class='pic'><img src='bild.jpg'></div></div>"
            "<div class='row'><h2>Freitag 05.02.2027 - Konzert</h2></div>"
        ).encode(),
        ".row:has(h2)",
        {"title": "h2", "image": "::next-attr(.pic img, src)"},
        page_url="https://example.org/programm/",
    )

    # src is resolved against the page like any ::attr(src)
    assert rows[0]["image"] == "https://example.org/programm/bild.jpg"
    # the last heading has no row after it
    assert rows[1]["image"] is None


def test_relative_urls_resolve_against_the_base_href():
    # ClubDesk pages set <base href="/clubdesk/">, as browsers resolve it
    rows = _extract_page(
        (
            "<html><head><base href='/clubdesk/'></head><body>"
            "<div class='item'><img src='fileservlet?id=1'><a href='seite'>x</a></div>"
            "</body></html>"
        ).encode(),
        ".item",
        {"image": "img::attr(src)", "url": "a::attr(href)"},
        page_url="https://example.org/aktuelles/konzerte",
    )

    assert rows[0]["image"] == "https://example.org/clubdesk/fileservlet?id=1"
    assert rows[0]["url"] == "https://example.org/clubdesk/seite"


def test_next_with_a_second_suffix_is_invalid():
    with pytest.raises(ValueError, match="invalid selector"):
        _extract_page(
            ROWS.encode(),
            ".row",
            {"x": "::next(a::attr(href))"},
            page_url="https://example.org/",
        )


def test_split_termine_makes_one_record_per_date():
    records = [
        {
            "url": "https://example.org/a",
            "termine": "2026 24./31. OKTOBER",
            "zeit": "19 Uhr",
        },
        {"url": "https://example.org/b", "termine": None},
        {"url": None, "termine": "2026 7. NOVEMBER"},
    ]

    out = split_termine(records, SplitTermine(liste="termine", key="url"))

    assert out == [
        {
            "url": "https://example.org/a",
            "zeit": "19 Uhr",
            "karte_datum": "24.10.2026",
            "termin_id": "https://example.org/a|2026-10-24",
        },
        {
            "url": "https://example.org/a",
            "zeit": "19 Uhr",
            "karte_datum": "31.10.2026",
            "termin_id": "https://example.org/a|2026-10-31",
        },
    ]


def test_split_termine_lines_keeps_each_lines_clock():
    records = [
        {
            "ort": "Haus",
            "termine": "Sa 03. April 2027, 19:30 Uhr&nbsp;Premi\u00e8re<br>"
            "So 04. April 2027, 14:30 Uhr<br>Zusatz ohne Datum<br>"
            "Mo 05. April 2027, 10:00 Uhr, Baden",
        }
    ]

    out = split_termine(
        records,
        SplitTermine(liste="termine", key="ort", lines=True, skip_lines="Baden"),
    )

    assert [(r["karte_datum"], r["termin_id"]) for r in out] == [
        ("Sa 03. April 2027, 19:30 Uhr Premi\u00e8re", "Haus|2027-04-03"),
        ("So 04. April 2027, 14:30 Uhr", "Haus|2027-04-04"),
    ]


def test_split_termine_lines_use_the_trailing_year_and_the_heading_year():
    records = [
        {
            "k": "x",
            "termine": "<div>So 01. M\u00e4rz 2026, 17.00 Uhr, Kirche</div>"
            "<h4>Konzert 2027</h4><div>Sonntag 17. Januar, 16:30</div>"
            "<div>Kirche Bachs</div><div>Samstag 23. Januar, 20:00</div>"
            "<div>Kirche Hoengg</div>",
        }
    ]

    out = split_termine(
        records,
        SplitTermine(liste="termine", key="k", lines=True, skip_lines="Bachs"),
    )

    assert [(r["termin_id"], r["karte_datum"], r["folgezeile"]) for r in out] == [
        ("x|2026-03-01", "So 01. M\u00e4rz 2026, 17.00 Uhr, Kirche", "Konzert 2027"),
        ("x|2027-01-23", "Samstag 23. Januar 2027, 20:00", "Kirche Hoengg"),
    ]


def test_split_termine_lines_without_key_ids_ignore_headings():
    def ids(heading):
        records = [
            {
                "termine": f"<h4>{heading}</h4><div>Sonntag 17. Januar, 16:30</div>"
                "<div>Kirche Hoengg</div>",
            }
        ]
        out = split_termine(
            records, SplitTermine(liste="termine", key=None, lines=True)
        )
        return [r["termin_id"] for r in out]

    assert ids("Konzert 2027") == ids("Auftritte 2027")
    assert ids("Konzert 2027") == [
        "2027-01-17|Sonntag 17. Januar 2027, 16:30|Kirche Hoengg"
    ]


def test_split_termine_lines_ids_differ_for_two_times_at_one_church():
    records = [
        {
            "termine": "<div>Sonntag 17. Januar 2027, 10:00</div><div>Kirche</div>"
            "<div>Sonntag 17. Januar 2027, 17:00</div><div>Kirche</div>",
        }
    ]

    out = split_termine(records, SplitTermine(liste="termine", key=None, lines=True))

    assert len({r["termin_id"] for r in out}) == len(out)


def test_split_termine_without_lines_requires_a_key(tmp_path):
    from chreisplus.register.loader import _load_split_termine

    with pytest.raises(ValueError, match="key is required"):
        _load_split_termine({"split_termine": {"liste": "termine"}})
    assert _load_split_termine({"split_termine": {"liste": "t", "lines": True}})


def test_skip_records_drops_matching_titles():
    records = [
        {"title": "Eucharistiefeier"},
        {"title": "Turnen 60+"},
        {"title": "Probe Cantata Prima"},
        {"title": None},
    ]

    out = skip_records(
        records, SkipRecords(field="title", pattern="(?i)eucharist|probe")
    )

    assert out == [{"title": "Turnen 60+"}, {"title": None}]


def test_fill_down_copies_the_value_of_the_row_above():
    records = [
        {"datum": "10. Dezember", "zeit": "09:00"},
        {"datum": "", "zeit": "12:00"},
        {"datum": None, "zeit": "16:30"},
        {"datum": "11. Dezember", "zeit": "08:00"},
        {"datum": " ", "zeit": "19:00"},
    ]

    out = fill_down(records, ("datum",))

    assert [row["datum"] for row in out] == [
        "10. Dezember",
        "10. Dezember",
        "10. Dezember",
        "11. Dezember",
        "11. Dezember",
    ]
    assert records[1]["datum"] == ""


def test_split_termine_chronological_keeps_the_year_of_a_day_that_just_passed():
    records = [
        {"datum": "30. Dezember", "title": "A"},
        {"datum": "2. Januar", "title": "A"},
        {"datum": "5. Januar", "title": "B"},
    ]
    split = SplitTermine(liste="datum", key="title", chronological=True)

    # the listing still shows the 30th two days later: it stays in 2026
    out = split_termine(records, split, today=date(2027, 1, 1))
    assert [row["karte_datum"] for row in out] == [
        "30.12.2026",
        "02.01.2027",
        "05.01.2027",
    ]
    out = split_termine(records, split, today=date(2026, 12, 30))
    assert out[0]["karte_datum"] == "30.12.2026"
    # without the flag a passed day jumps to next year
    plain = split_termine(
        records[:1], SplitTermine(liste="datum", key="title"), today=date(2027, 1, 1)
    )
    assert plain[0]["karte_datum"] == "30.12.2027"


def test_skip_records_notice_needs_another_record_with_the_rest_of_the_title():
    records = [
        {"title": "Yoga"},
        {"title": "Keine Yoga!"},
        {"title": "Keine Angst"},
    ]

    out = skip_records(records, SkipRecords(field="title", notice="(?i)^keine\\s+"))

    assert [row["title"] for row in out] == ["Yoga", "Keine Angst"]


def test_split_termine_key_list_joins_the_fields():
    records = [
        {"datum": "10. Dezember", "title": "Café", "zeit": "10:00", "ort": "A"},
        {"datum": "10. Dezember", "title": "Café", "zeit": "14:00", "ort": "A"},
    ]
    split = SplitTermine(liste="datum", key=("title", "zeit", "ort"))

    out = split_termine(records, split, today=date(2026, 12, 1))

    assert [row["termin_id"] for row in out] == [
        "Café|10:00|A|2026-12-10",
        "Café|14:00|A|2026-12-10",
    ]
