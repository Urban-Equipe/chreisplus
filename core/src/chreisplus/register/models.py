from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CrawlEnrichment:
    url: str
    item_selector: str
    selectors: dict[str, str]
    primary_key: str
    enrichment_key: str
    fields: tuple[str, ...]
    required: bool


@dataclass(frozen=True)
class GeoBounds:
    min_lat: float
    max_lat: float
    min_lon: float
    max_lon: float


@dataclass(frozen=True)
class GeoConfig:
    required: bool
    bounds: GeoBounds


@dataclass(frozen=True)
class Source:
    id: str
    name: str
    organisation: dict
    adapter: str
    url: str
    frequenz: str
    entitaet: str
    external_id_path: str
    mapping: dict[str, str]
    kategorien_mapping: dict[str, list[str]] | None
    defaults: dict | None
    lizenz: str
    bildrechte: str
    aktiv: bool
    item_selector: str | None = None
    selectors: dict[str, str] | None = None
    pagination: dict | None = None
    enrichments: tuple[CrawlEnrichment, ...] = ()
    geo: GeoConfig | None = None
