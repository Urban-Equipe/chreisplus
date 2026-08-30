from __future__ import annotations

from dataclasses import dataclass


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
