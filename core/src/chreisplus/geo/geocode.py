from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal, Protocol

from chreisplus.issues import RecordIssue

GEOCODE_ENTITY_TYPES = frozenset({"treffpunkt", "aktivitaet", "organisation"})
ALLOWED_ORIGINS = frozenset({"address", "gazetteer", "swissnames"})
GEOCODER_ID = "geoadmin-searchserver"
GEOCODER_VERSION = 1
SWISS_MIN_LAT = 45.80
SWISS_MAX_LAT = 47.85
SWISS_MIN_LON = 5.90
SWISS_MAX_LON = 10.55
LV95_EAST_MIN = 2_400_000.0
LV95_EAST_MAX = 2_900_000.0
LV95_NORTH_MIN = 1_000_000.0
LV95_NORTH_MAX = 1_400_000.0
TTL_DAYS = {"miss": 7, "ambiguous": 30, "implausible": 30}


@dataclass(frozen=True)
class GeoLookup:
    kind: Literal["hit", "miss", "ambiguous", "implausible", "error"]
    lat: float | None = None
    lon: float | None = None
    origin: str | None = None
    label: str | None = None
    message: str = ""
    from_cache: bool = False


class Geocoder(Protocol):
    def geocode(self, address: str) -> GeoLookup: ...


def collapse_whitespace(address: str) -> str:
    return re.sub(r"\s+", " ", address.strip())


def normalize_address_key(address: str) -> str:
    collapsed = collapse_whitespace(unicodedata.normalize("NFKC", address))
    return collapsed.casefold()


def apply_geocode(
    doc: dict,
    entitaet: str,
    geocoder: Geocoder | None,
) -> tuple[dict, list[RecordIssue], GeoLookup | None]:
    if geocoder is None or entitaet not in GEOCODE_ENTITY_TYPES:
        return doc, [], None
    adresse = doc.get("adresse")
    if not isinstance(adresse, str) or not collapse_whitespace(adresse):
        return doc, [], None
    if doc.get("lat") is not None or doc.get("lon") is not None:
        return doc, [], None

    lookup = geocoder.geocode(adresse)
    out = dict(doc)
    if lookup.kind == "hit":
        out["lat"] = lookup.lat
        out["lon"] = lookup.lon
        return out, [], lookup

    external_id = doc.get("external_id")
    issue = RecordIssue(
        kind=f"geocode_{lookup.kind}",
        severity="warn",
        external_id=external_id if isinstance(external_id, str) else None,
        fields=("lat", "lon"),
        message=lookup.message,
    )
    return out, [issue], lookup
