from __future__ import annotations

import re
import unicodedata
from pathlib import Path, PurePosixPath
from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import yaml

from chreisplus.register.models import (
    CrawlEnrichment,
    CrawlFollow,
    GeoBounds,
    GeoConfig,
    HttpImagesLimits,
    HttpImagesMediaConfig,
    LocalFotos,
    MediaConfig,
    MediaLimits,
    SkipRecords,
    Source,
    SplitTermine,
    StaticImageMediaConfig,
)
from chreisplus.transform.validate import validate_quelle
from chreisplus.transform.zielgruppen_map import validate_zielgruppen_config

BILDRECHTE_DEFAULT = "urheberrecht-vorbehalten"


def _load_enrichments(raw: dict) -> tuple[CrawlEnrichment, ...]:
    return tuple(
        CrawlEnrichment(
            url=item["url"],
            item_selector=item["item_selector"],
            selectors=dict(item["selectors"]),
            primary_key=item["join"]["primary"],
            enrichment_key=item["join"]["enrichment"],
            fields=tuple(item["fields"]),
            required=item["required"],
            join_by=item["join"].get("by", "text"),
        )
        for item in raw.get("enrichments", [])
    )


def _load_skip_records(raw: dict) -> tuple[SkipRecords, ...]:
    items = raw.get("skip_records")
    if items is None:
        return ()
    if isinstance(items, dict):
        items = [items]
    for item in items:
        for key in ("pattern", "notice"):
            try:
                re.compile(item.get(key, ""))
            except re.error as exc:
                raise ValueError(
                    f"skip_records.{key} is not a valid regex: {exc}"
                ) from exc
    return tuple(
        SkipRecords(
            field=i["field"], pattern=i.get("pattern", ""), notice=i.get("notice", "")
        )
        for i in items
    )


def _load_split_termine(raw: dict) -> SplitTermine | None:
    item = raw.get("split_termine")
    if item is None:
        return None
    if not item.get("key") and not item.get("lines"):
        raise ValueError("split_termine.key is required unless lines is true")
    return SplitTermine(
        liste=item["liste"],
        key=(
            item.get("key")
            if isinstance(item.get("key"), str) or item.get("key") is None
            else tuple(item["key"])
        ),
        chronological=bool(item.get("chronological", False)),
        lines=bool(item.get("lines", False)),
        skip_lines=item.get("skip_lines"),
    )


def _load_follow(raw: dict) -> CrawlFollow | None:
    item = raw.get("follow")
    if item is None:
        return None
    return CrawlFollow(
        url_field=item["url"],
        selectors=dict(item["selectors"]),
        exclude=tuple(item.get("exclude") or ()),
        required=item["required"],
        refetch=bool(item.get("refetch", False)),
    )


_FOTO_MAGIC = (
    (b"\xff\xd8\xff", ".jpg"),
    (b"\x89PNG\r\n\x1a\n", ".png"),
)


def _foto_extension(body: bytes) -> str | None:
    for magic, extension in _FOTO_MAGIC:
        if body.startswith(magic):
            return extension
    if len(body) >= 12 and body.startswith(b"RIFF") and body[8:12] == b"WEBP":
        return ".webp"
    return None


def _resolve_source_file(quelle_path: Path, raw_file: object, *, kind: str) -> Path:
    if (
        not isinstance(raw_file, str)
        or raw_file == ""
        or raw_file.startswith(("/", "\\"))
    ):
        raise ValueError(f"{kind} file must be a relative path")
    raw_file = unicodedata.normalize("NFC", raw_file)
    relative = PurePosixPath(raw_file)
    if relative.is_absolute() or ".." in relative.parts or "\\" in raw_file:
        raise ValueError(f"{kind} file must not contain '..'")
    root = quelle_path.parent.resolve()
    resolved = (quelle_path.parent / Path(raw_file)).resolve()
    if resolved != root and root not in resolved.parents:
        raise ValueError(f"{kind} file must stay inside the source directory")
    return resolved


_FOTO_LIZENZ = frozenset(
    {"cc0", "cc-by-sa-4.0", "public-domain-mark", "urheberrecht-vorbehalten"}
)


def _load_fotos(raw: dict, quelle_path: Path) -> LocalFotos | None:
    item = raw.get("fotos")
    if item is None:
        return None
    lizenz = item["lizenz"]
    if lizenz not in _FOTO_LIZENZ:
        raise ValueError(f"fotos lizenz is not supported: {lizenz}")
    urheber = item["urheber"]
    if not isinstance(urheber, str) or urheber.strip() == "":
        raise ValueError("fotos urheber must be a non-empty string")
    quelle_url = item["quelle_url"]
    parsed = urlparse(quelle_url)
    if parsed.scheme not in ("http", "https") or parsed.netloc == "":
        raise ValueError(f"fotos quelle_url must be an http(s) URL: {quelle_url}")
    dateien: dict[str, str] = {}
    nachweise: dict[str, tuple[str, str]] = {}
    lizenzen: dict[str, str] = {}
    for key, rel in item["dateien"].items():
        file_rel, credit, own_lizenz = _foto_datei(rel, urheber, quelle_url, lizenz)
        resolved = _resolve_source_file(quelle_path, file_rel, kind="fotos")
        if not resolved.is_file():
            raise ValueError(f"fotos file not found: {file_rel}")
        body = resolved.read_bytes()
        if _foto_extension(body) is None:
            raise ValueError(f"fotos file is not a JPEG, PNG or WebP: {file_rel}")
        dateien[str(key)] = str(resolved)
        if credit is not None:
            nachweise[str(key)] = credit
        if own_lizenz is not None:
            lizenzen[str(key)] = own_lizenz
    return LocalFotos(
        herkunft=item["herkunft"],
        lizenz=lizenz,
        urheber=urheber,
        quelle_url=quelle_url,
        dateien=dateien,
        nachweise=nachweise,
        lizenzen=lizenzen,
    )


def _foto_datei(
    rel: object, urheber: str, quelle_url: str, lizenz: str
) -> tuple[str, tuple[str, str] | None, str | None]:
    if isinstance(rel, str):
        return rel, None, None
    if not isinstance(rel, dict):
        raise TypeError("fotos dateien entry must be a path or a datei object")
    file_rel = rel["datei"]
    own_urheber = rel["urheber"]
    own_url = rel["quelle_url"]
    if not isinstance(own_urheber, str) or own_urheber.strip() == "":
        raise ValueError("fotos urheber must be a non-empty string")
    parsed = urlparse(own_url)
    if parsed.scheme not in ("http", "https") or parsed.netloc == "":
        raise ValueError(f"fotos quelle_url must be an http(s) URL: {own_url}")
    own_lizenz = rel.get("lizenz")
    if own_lizenz is not None and own_lizenz not in _FOTO_LIZENZ:
        raise ValueError(f"fotos lizenz is not supported: {own_lizenz}")
    credit = (
        None
        if (own_urheber, own_url) == (urheber, quelle_url)
        else (own_urheber, own_url)
    )
    if own_lizenz in (None, lizenz):
        own_lizenz = None
    return file_rel, credit, own_lizenz


def _static_image_file(quelle_path: Path, raw_file: object) -> Path:
    resolved = _resolve_source_file(quelle_path, raw_file, kind="static_image")
    if not resolved.name.endswith(".png"):
        raise ValueError(f"static_image file must be a .png: {raw_file}")
    if not resolved.is_file() or resolved.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"static_image file not found or not a PNG: {raw_file}")
    return resolved


def _load_media(
    raw: dict, quelle_path: Path
) -> MediaConfig | HttpImagesMediaConfig | StaticImageMediaConfig | None:
    value = raw.get("media")
    if value is None:
        return None
    if value["type"] == "static_image":
        resolved = _static_image_file(quelle_path, value["file"])
        return StaticImageMediaConfig(
            type=value["type"],
            file=str(resolved),
            bild_herkunft=value["bild_herkunft"],
        )
    if value["type"] == "http_images":
        limits_raw = value["limits"]
        for field in ("max_file_bytes", "max_entries", "max_total_bytes"):
            if limits_raw[field] < 1:
                raise ValueError(f"{field} must be greater than or equal to 1")
        return HttpImagesMediaConfig(
            type=value["type"],
            url_path=value["url_path"],
            limit=value["limit"],
            bild_herkunft=value["bild_herkunft"],
            limits=HttpImagesLimits(**limits_raw),
        )
    pattern = re.compile(value["path_regex"])
    if "key" not in pattern.groupindex:
        raise ValueError("media path_regex must define named group 'key'")
    limits_raw = value["limits"]
    for field in (
        "max_archive_bytes",
        "max_entries",
        "max_file_bytes",
        "max_total_uncompressed_bytes",
    ):
        if limits_raw[field] < 1:
            raise ValueError(f"{field} must be greater than or equal to 1")
    return MediaConfig(
        type=value["type"],
        url=value["url"],
        record_key=value["record_key"],
        path_regex=value["path_regex"],
        limit=value["limit"],
        bild_herkunft=value["bild_herkunft"],
        source_url=value["source_url"],
        limits=MediaLimits(**value["limits"]),
    )


def _as_query_params(raw: object) -> dict[str, str]:
    if not isinstance(raw, dict):
        return {}
    out: dict[str, str] = {}
    for key, value in raw.items():
        if isinstance(value, bool):
            out[str(key)] = "true" if value else "false"
        elif value is None:
            out[str(key)] = ""
        else:
            out[str(key)] = str(value)
    return out


def _load_variants(raw: dict) -> tuple[dict, ...]:
    items = raw.get("variants")
    if not items:
        return ()
    loaded: list[dict] = []
    for item in items:
        loaded_item = {
            "params": _as_query_params(item.get("params") or {}),
            "inject": {
                str(key): str(value)
                for key, value in (item.get("inject") or {}).items()
            },
        }
        if item.get("drop") is True:
            loaded_item["drop"] = True
        if item.get("exempt") is True:
            loaded_item["exempt"] = True
        loaded.append(loaded_item)
    return tuple(loaded)


def _load_geo(raw: dict) -> GeoConfig | None:
    value = raw.get("geo")
    if value is None:
        return None
    bounds = value["bounds"]
    if bounds["min_lat"] >= bounds["max_lat"] or bounds["min_lon"] >= bounds["max_lon"]:
        raise ValueError("geo bounds are inverted")
    return GeoConfig(
        required=value["required"],
        bounds=GeoBounds(**bounds),
        drop_outside=bool(value.get("drop_outside", False)),
    )


def _load_zeitzone(raw: dict) -> str | None:
    value = raw.get("zeitzone")
    if value is None:
        return None
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError(f"zeitzone is not a known IANA zone: {value}") from exc
    return value


def load_quelle_file(path: Path) -> Source:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise TypeError(f"{path}: expected mapping, got {type(raw).__name__}")
    errors = validate_quelle(raw)
    if errors:
        raise ValueError(f"{path}: {'; '.join(errors)}")
    # keine only where the source explicitly forbade using its pictures
    bildrechte = raw.get("bildrechte", BILDRECHTE_DEFAULT)
    if raw.get("media") is not None and bildrechte == "keine":
        # images without stated rights would be published without a licence
        raise ValueError(f"{path}: media needs bildrechte other than keine")
    try:
        validate_zielgruppen_config(
            raw.get("zielgruppen_mapping"),
            (raw.get("defaults") or {}).get("zielgruppen"),
        )
    except ValueError as exc:
        raise ValueError(f"{path}: {exc}") from exc
    return Source(
        id=raw["id"],
        name=raw["name"],
        organisation=raw["organisation"],
        adapter=raw["adapter"],
        url=raw["url"],
        frequenz=raw["frequenz"],
        entitaet=raw["entitaet"],
        external_id_path=raw["external_id"],
        mapping=raw["mapping"],
        kategorien_mapping=raw.get("kategorien_mapping"),
        zielgruppen_mapping=raw.get("zielgruppen_mapping"),
        defaults=raw.get("defaults"),
        lizenz=raw["lizenz"],
        bildrechte=bildrechte,
        aktiv=raw["aktiv"],
        item_selector=raw.get("item_selector"),
        selectors=raw.get("selectors"),
        pagination=raw.get("pagination"),
        enrichments=_load_enrichments(raw),
        follow=_load_follow(raw),
        geo=_load_geo(raw),
        public_url=raw.get("public_url"),
        media=_load_media(raw, path),
        fotos=_load_fotos(raw, path),
        query=raw.get("query"),
        records_path=raw.get("records_path"),
        json_script_id=raw.get("json_script_id"),
        next_link=raw.get("next_link"),
        adapter_timeout_s=raw.get("adapter_timeout_s"),
        records=tuple(raw.get("records") or ()),
        exclude=tuple(raw.get("exclude") or ()),
        exclude_ids=frozenset(raw.get("exclude_ids") or ()),
        params=_as_query_params(raw["params"]) if "params" in raw else None,
        zeitraum=raw.get("zeitraum"),
        variants=_load_variants(raw),
        merge=raw.get("merge"),
        page_param=raw.get("page_param"),
        zeitzone=_load_zeitzone(raw),
        split_termine=_load_split_termine(raw),
        skip_records=_load_skip_records(raw),
        fill_down=tuple(raw.get("fill_down") or ()),
    )


def load_register(instance_dir: Path) -> list[Source]:
    return [load_quelle_file(p) for p in sorted(instance_dir.glob("quellen/*.yml"))]
