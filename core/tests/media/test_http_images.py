from __future__ import annotations

import hashlib
import json
from pathlib import Path

from chreisplus.register.models import (
    HttpImagesLimits,
    HttpImagesMediaConfig,
    Source,
)
from chreisplus.store.identity import upsert_key

JPEG = b"\xff\xd8\xff\xe0" + b"test-jpeg"
SVG = b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"


def _source(*, max_entries: int = 10, max_total_bytes: int = 4096) -> Source:
    return Source(
        id="prog",
        name="Prog",
        organisation={"name": "Org"},
        adapter="crawl",
        url="file:list.html",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={"titel": "title", "bilder": {"path": "_media.bilder"}},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="urheberrecht-vorbehalten",
        aktiv=True,
        media=HttpImagesMediaConfig(
            type="http_images",
            url_path="image",
            limit=1,
            bild_herkunft="quelle",
            limits=HttpImagesLimits(
                max_file_bytes=1024,
                max_entries=max_entries,
                max_total_bytes=max_total_bytes,
            ),
        ),
    )


def test_prepare_http_images_downloads_once_and_injects(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        calls.append(url)
        return JPEG

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", fake_get)
    source = _source()
    url = "https://example.org/a.jpg"
    records = [{"url": "https://example.org/a", "image": url, "title": "A"}]
    ext_id = upsert_key("prog", "https://example.org/a")
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "abc"},
    )
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    assert calls == [url]
    assert records[0]["_media"]["bilder"] == [
        {
            "bild_url": f"/bilder/prog/{digest}.jpg",
            "bild_quelle_url": url,
            "bild_herkunft": "quelle",
            "bild_urheber": "Org",
            "bild_lizenz": "urheberrecht-vorbehalten",
        }
    ]
    assert (prepared.staging_dir / f"{digest}.jpg").read_bytes() == JPEG
    prepared.cleanup()


def test_prepare_http_images_shares_one_get_for_two_records(
    tmp_path: Path, monkeypatch
):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []
    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: calls.append(url) or JPEG,
    )
    source = _source()
    url = "https://example.org/shared.jpg"
    records = [
        {"url": "https://example.org/a", "image": url},
        {"url": "https://example.org/b", "image": url},
    ]
    followed = {
        upsert_key("prog", "https://example.org/a"): "1",
        upsert_key("prog", "https://example.org/b"): "2",
    }
    prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    ).cleanup()
    assert calls == [url]
    assert (
        records[0]["_media"]["bilder"][0]["bild_url"]
        == records[1]["_media"]["bilder"][0]["bild_url"]
    )


def test_prepare_http_images_reuses_url_when_max_entries_reached(
    tmp_path: Path, monkeypatch
):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []
    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: calls.append(url) or JPEG,
    )
    source = _source(max_entries=1)
    url = "https://example.org/shared.jpg"
    records = [
        {"url": "https://example.org/a", "image": url},
        {"url": "https://example.org/b", "image": url},
    ]
    followed = {
        upsert_key("prog", "https://example.org/a"): "1",
        upsert_key("prog", "https://example.org/b"): "2",
    }
    prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    ).cleanup()
    assert calls == [url]
    assert "_media" in records[0]
    assert "_media" in records[1]
    assert (
        records[0]["_media"]["bilder"][0]["bild_url"]
        == records[1]["_media"]["bilder"][0]["bild_url"]
    )


def test_prepare_http_images_reuses_on_disk_file_when_max_entries_reached(
    tmp_path: Path, monkeypatch
):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []
    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: calls.append(url) or JPEG,
    )
    url_a = "https://example.org/a.jpg"
    url_b = "https://example.org/b.jpg"
    digest_b = hashlib.sha256(url_b.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest_b}.jpg").write_bytes(JPEG)
    source = _source(max_entries=1)
    records = [
        {"url": "https://example.org/a", "image": url_a},
        {"url": "https://example.org/b", "image": url_b},
    ]
    followed = {upsert_key("prog", rec["url"]): "1" for rec in records}
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    )
    assert calls == [url_a]
    assert "_media" in records[1]
    assert (
        records[1]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest_b}.jpg"
    )
    prepared.cleanup()


def test_prepare_http_images_fallback_writes_bilder_by_key(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: (_ for _ in ()).throw(OSError("fail")),
    )
    source = _source()
    rec_url = "https://example.org/a"
    ext_id = upsert_key("prog", rec_url)
    target_dir = tmp_path / "data" / "bilder" / "prog"
    target_dir.mkdir(parents=True)
    first = {
        "bild_url": "/bilder/prog/old.jpg",
        "bild_quelle_url": "https://example.org/old.jpg",
        "bild_herkunft": "quelle",
        "bild_urheber": None,
    }
    second = {
        "bild_url": "/bilder/prog/extra.jpg",
        "bild_quelle_url": "https://example.org/extra.jpg",
        "bild_herkunft": "quelle",
        "bild_urheber": None,
    }
    (target_dir / "old.jpg").write_bytes(JPEG)
    (target_dir / "extra.jpg").write_bytes(JPEG)
    doc_path = tmp_path / "doc.json"
    doc_path.write_text(json.dumps({"bilder": [first, second]}), encoding="utf-8")
    records = [{"url": rec_url, "image": "https://example.org/new.jpg"}]
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: doc_path},
        skipped_follow=(),
        followed_ok={ext_id: "abc"},
    )
    copied = records[0]["_media"]["bilder"]
    assert prepared.bilder_by_key[ext_id] == copied
    assert copied == [first]
    prepared.cleanup()


def test_prepare_http_images_skips_invalidurl_without_aborting_batch(
    tmp_path: Path, monkeypatch
):
    from http.client import InvalidURL

    from chreisplus.media.http_images import prepare_http_images

    def fake_get(url, fixtures_dir, http=None):
        if "Talente" in url:
            raise InvalidURL(
                "URL can't contain control characters. "
                "'/Junge Talente.jpg' (found at least ' ')"
            )
        return JPEG

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", fake_get)
    source = _source()
    good = "https://example.org/a.jpg"
    records = [
        {"url": "https://example.org/a", "image": good, "title": "A"},
        {
            "url": "https://example.org/b",
            "image": "https://example.org/Junge Talente.jpg",
            "title": "B",
        },
    ]
    followed = {upsert_key("prog", rec["url"]): "1" for rec in records}
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    )
    digest = hashlib.sha256(good.encode("utf-8")).hexdigest()
    assert records[0]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest}.jpg"
    assert "_media" not in records[1]
    assert prepared.stats.selected == 1
    assert prepared.stats.missing == 1
    prepared.cleanup()


def test_prepare_http_images_skips_svg_and_data_uri(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: SVG,
    )
    source = _source()
    records = [
        {"url": "https://example.org/a", "image": "data:image/gif;base64,xxxx"},
        {"url": "https://example.org/b", "image": "https://example.org/x.svg"},
    ]
    followed = {upsert_key("prog", rec["url"]): "1" for rec in records}
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok=followed,
    )
    assert "_media" not in records[0]
    assert "_media" not in records[1]
    assert prepared.stats.invalid >= 1
    prepared.cleanup()


def test_second_prepare_does_not_get_existing_url(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []

    def fake_get(url, fixtures_dir, http=None):
        calls.append(url)
        return JPEG

    monkeypatch.setattr("chreisplus.media.http_images.get_payload", fake_get)
    source = _source()
    url = "https://example.org/a.jpg"
    records = [{"url": "https://example.org/a", "image": url}]
    ext_id = upsert_key("prog", "https://example.org/a")
    first = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    )
    first.commit()
    calls.clear()
    records2 = [{"url": "https://example.org/a", "image": url}]
    second = prepare_http_images(
        records2,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    )
    assert calls == []
    assert records2[0]["_media"]["bilder"][0]["bild_quelle_url"] == url
    second.cleanup()


def test_skipped_follow_reuses_stored_bilder(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda *args, **kwargs: (_ for _ in ()).throw(AssertionError("no GET")),
    )
    source = _source()
    url = "https://example.org/a.jpg"
    ext_id = upsert_key("prog", "https://example.org/a")
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest}.jpg").write_bytes(JPEG)
    entity = tmp_path / "entity.json"
    entity.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": f"/bilder/prog/{digest}.jpg",
                        "bild_quelle_url": url,
                        "bild_herkunft": "quelle",
                        "bild_urheber": None,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    records = [{"url": "https://example.org/a", "image": None}]
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: entity},
        skipped_follow=(ext_id,),
        followed_ok={},
    )
    assert records[0]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest}.jpg"
    prepared.cleanup()


def test_follow_failed_reuses_stored_bilder(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda *args, **kwargs: (_ for _ in ()).throw(AssertionError("no GET")),
    )
    source = _source()
    url = "https://example.org/a.jpg"
    ext_id = upsert_key("prog", "https://example.org/a")
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest}.jpg").write_bytes(JPEG)
    entity = tmp_path / "entity.json"
    entity.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": f"/bilder/prog/{digest}.jpg",
                        "bild_quelle_url": url,
                        "bild_herkunft": "quelle",
                        "bild_urheber": None,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    records = [{"url": "https://example.org/a", "image": None}]
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: entity},
        skipped_follow=(),
        followed_ok={},
    )
    assert records[0]["_media"]["bilder"][0]["bild_url"] == f"/bilder/prog/{digest}.jpg"
    prepared.cleanup()


def test_successful_follow_without_image_clears_bilder(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda *args, **kwargs: JPEG,
    )
    source = _source()
    url = "https://example.org/a.jpg"
    ext_id = upsert_key("prog", "https://example.org/a")
    digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
    target = tmp_path / "data" / "bilder" / "prog"
    target.mkdir(parents=True)
    (target / f"{digest}.jpg").write_bytes(JPEG)
    entity = tmp_path / "entity.json"
    entity.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": f"/bilder/prog/{digest}.jpg",
                        "bild_quelle_url": url,
                        "bild_herkunft": "quelle",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    records = [{"url": "https://example.org/a", "image": None}]
    prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: entity},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    ).cleanup()
    assert "_media" not in records[0]


def test_cap_hit_empty_stored_fallback_counts_missing(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: JPEG,
    )
    source = _source(max_entries=1)
    records = [
        {"url": "https://example.org/a", "image": "https://example.org/a.jpg"},
        {"url": "https://example.org/b", "image": "https://example.org/b.jpg"},
    ]
    ext_a = upsert_key("prog", "https://example.org/a")
    ext_b = upsert_key("prog", "https://example.org/b")
    (tmp_path / "data" / "bilder" / "prog").mkdir(parents=True)
    doc_path = tmp_path / "doc.json"
    doc_path.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": "/bilder/prog/gone.jpg",
                        "bild_quelle_url": "https://example.org/old.jpg",
                        "bild_herkunft": "quelle",
                        "bild_urheber": None,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_b: doc_path},
        skipped_follow=(),
        followed_ok={ext_a: "1", ext_b: "2"},
    )
    assert "_media" not in records[1]
    assert prepared.stats.missing == 1
    prepared.cleanup()


def test_max_total_bytes_empty_stored_fallback_counts_missing(
    tmp_path: Path, monkeypatch
):
    from chreisplus.media.http_images import prepare_http_images

    calls: list[str] = []
    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: calls.append(url) or JPEG,
    )
    source = _source(max_total_bytes=len(JPEG) + 1)
    records = [
        {"url": "https://example.org/a", "image": "https://example.org/a.jpg"},
        {"url": "https://example.org/b", "image": "https://example.org/b.jpg"},
    ]
    ext_a = upsert_key("prog", "https://example.org/a")
    ext_b = upsert_key("prog", "https://example.org/b")
    (tmp_path / "data" / "bilder" / "prog").mkdir(parents=True)
    doc_path = tmp_path / "doc.json"
    doc_path.write_text(
        json.dumps(
            {
                "bilder": [
                    {
                        "bild_url": "/bilder/prog/gone.jpg",
                        "bild_quelle_url": "https://example.org/old.jpg",
                        "bild_herkunft": "quelle",
                        "bild_urheber": None,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_b: doc_path},
        skipped_follow=(),
        followed_ok={ext_a: "1", ext_b: "2"},
    )
    assert calls == [
        "https://example.org/a.jpg",
        "https://example.org/b.jpg",
    ]
    assert "_media" not in records[1]
    assert prepared.stats.missing == 1
    prepared.cleanup()


def test_copy_stored_bilder_stops_at_limit(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: (_ for _ in ()).throw(OSError("fail")),
    )
    source = _source()
    rec_url = "https://example.org/a"
    ext_id = upsert_key("prog", rec_url)
    target_dir = tmp_path / "data" / "bilder" / "prog"
    target_dir.mkdir(parents=True)
    first = {
        "bild_url": "/bilder/prog/old.jpg",
        "bild_quelle_url": "https://example.org/old.jpg",
        "bild_herkunft": "quelle",
        "bild_urheber": None,
    }
    second = {
        "bild_url": "/bilder/prog/extra.jpg",
        "bild_quelle_url": "https://example.org/extra.jpg",
        "bild_herkunft": "quelle",
        "bild_urheber": None,
    }
    (target_dir / "old.jpg").write_bytes(JPEG)
    (target_dir / "extra.jpg").write_bytes(JPEG)
    doc_path = tmp_path / "doc.json"
    doc_path.write_text(json.dumps({"bilder": [first, second]}), encoding="utf-8")
    records = [{"url": rec_url, "image": "https://example.org/new.jpg"}]
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={ext_id: doc_path},
        skipped_follow=(),
        followed_ok={ext_id: "abc"},
    )
    assert records[0]["_media"]["bilder"] == [first]
    assert (prepared.staging_dir / "old.jpg").is_file()
    assert not (prepared.staging_dir / "extra.jpg").exists()
    prepared.cleanup()


def test_prepare_http_images_sweeps_stale_staging_dirs(tmp_path: Path, monkeypatch):
    from chreisplus.media.http_images import prepare_http_images

    monkeypatch.setattr(
        "chreisplus.media.http_images.get_payload",
        lambda url, fixtures_dir, http=None: JPEG,
    )
    parent = tmp_path / "data" / "bilder"
    parent.mkdir(parents=True)
    stale = parent / ".prog.staging-leftover"
    stale.mkdir()
    (stale / "junk.jpg").write_bytes(JPEG)
    other = parent / ".other.staging-keep"
    other.mkdir()
    (other / "keep.jpg").write_bytes(JPEG)
    source = _source()
    url = "https://example.org/a.jpg"
    records = [{"url": "https://example.org/a", "image": url}]
    ext_id = upsert_key("prog", "https://example.org/a")
    prepared = prepare_http_images(
        records,
        source,
        tmp_path,
        fixtures_dir=tmp_path,
        http=None,
        index={},
        skipped_follow=(),
        followed_ok={ext_id: "1"},
    )
    assert not stale.exists()
    assert other.exists()
    assert prepared.staging_dir.exists()
    prepared.cleanup()
