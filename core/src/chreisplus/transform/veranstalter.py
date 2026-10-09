from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from chreisplus.register.models import Source
from chreisplus.store.identity import assign_id_and_slug, slugify, upsert_key
from chreisplus.transform.mapping import html_text

_VERANSTALTER_LABEL = re.compile(
    r"^\s*veranstalter(?:in)?\s*:\s*(.+?)\s*$",
    re.IGNORECASE,
)
_VERANSTALTER_IN_TEXT = re.compile(
    r"(?:^|\n)\s*veranstalter(?:in)?\s*:\s*(.+?)(?:\n|$)",
    re.IGNORECASE,
)


def normalize_organiser_name(name: str) -> str:
    folded = html_text(name).strip()
    return re.sub(r"\s+", " ", folded)


def _name_key(name: str) -> str:
    return slugify(normalize_organiser_name(name))


def parse_veranstalter_label(text: str) -> str | None:
    """Strip a leading «Veranstalter: …» label from crawl snippets."""
    match = _VERANSTALTER_LABEL.match(html_text(text))
    if match is None:
        return None
    name = normalize_organiser_name(match.group(1))
    return name or None


def veranstalter_from_description(description: Any) -> str | None:
    if description is None:
        return None
    text = html_text(str(description))
    match = _VERANSTALTER_IN_TEXT.search(text)
    if match is None:
        return None
    name = normalize_organiser_name(match.group(1))
    return name or None


def veranstalter_from_raw(raw: dict[str, Any]) -> tuple[str | None, str | None]:
    """Return (name, website) extracted from adapter fields, if any."""
    website: str | None = None
    for key in ("veranstalter_url", "organizer_url"):
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            website = value.strip()
            break

    for key in ("veranstalter", "organizer"):
        value = raw.get(key)
        if value is None:
            continue
        if isinstance(value, dict):
            name_val = value.get("name")
            if isinstance(name_val, str) and name_val.strip():
                if website is None and isinstance(value.get("url"), str):
                    website = value["url"].strip() or None
                return normalize_organiser_name(name_val), website
            continue
        if isinstance(value, str) and value.strip():
            parsed = parse_veranstalter_label(value)
            name = parsed if parsed is not None else normalize_organiser_name(value)
            return (name or None), website

    from_description = veranstalter_from_description(raw.get("description"))
    if from_description is not None:
        return from_description, website
    return None, website


@dataclass(frozen=True)
class VeranstalterHint:
    name: str
    website: str | None = None


@dataclass
class VeranstalterResolver:
    source: Source
    instance_dir: Path
    now_iso: str
    _by_name: dict[str, str]
    _pending: dict[str, dict]

    @classmethod
    def load(
        cls, source: Source, instance_dir: Path, now_iso: str
    ) -> VeranstalterResolver:
        by_name: dict[str, str] = {}
        org_dir = instance_dir / "data" / "organisationen"
        if org_dir.is_dir():
            for path in sorted(org_dir.rglob("*.json")):
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError):
                    continue
                name = data.get("name")
                org_id = data.get("id")
                if isinstance(name, str) and isinstance(org_id, str):
                    by_name[_name_key(name)] = org_id
        return cls(
            source=source,
            instance_dir=instance_dir,
            now_iso=now_iso,
            _by_name=by_name,
            _pending={},
        )

    def _source_org_id(self) -> str:
        return f"og_{self.source.id}"

    def _source_org_name_key(self) -> str:
        return _name_key(str(self.source.organisation["name"]))

    def resolve_hint(self, hint: VeranstalterHint) -> tuple[str | None, dict | None]:
        key = _name_key(hint.name)
        if not key:
            return None, None
        if key == self._source_org_name_key():
            return self._source_org_id(), None
        existing = self._by_name.get(key)
        if existing is not None:
            return existing, None
        pending = self._pending.get(key)
        if pending is not None:
            return pending["id"], None

        external_id = upsert_key(self.source.id, f"veranstalter:{key}")
        entity_id, slug = assign_id_and_slug(
            "organisation",
            hint.name,
            external_id,
            None,
        )
        doc: dict[str, Any] = {
            "id": entity_id,
            "slug": slug,
            "external_id": external_id,
            "source": self.source.id,
            "source_url": self.source.public_url or self.source.url,
            "first_seen": self.now_iso,
            "manuell_bearbeitet": False,
            "lizenz": self.source.lizenz,
            "name": hint.name,
            "website": hint.website,
        }
        self._by_name[key] = entity_id
        self._pending[key] = doc
        return entity_id, doc

    def apply_to_document(
        self,
        raw: dict[str, Any],
        document: dict[str, Any],
    ) -> tuple[dict[str, Any], list[dict]]:
        if document.get("organisation_id") is not None:
            return document, []
        name, website = veranstalter_from_raw(raw)
        if name is None:
            return document, []
        org_id, doc = self.resolve_hint(VeranstalterHint(name=name, website=website))
        if org_id is None:
            return document, []
        document = dict(document)
        document["organisation_id"] = org_id
        org_docs = [doc] if doc is not None else []
        return document, org_docs

    def pending_organisation_docs(self) -> list[dict]:
        return list(self._pending.values())
