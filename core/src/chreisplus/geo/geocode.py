from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal, Protocol

from chreisplus.issues import RecordIssue

GEOCODE_ENTITY_TYPES = frozenset({"treffpunkt", "aktivitaet", "organisation"})
ALLOWED_ORIGINS = frozenset({"address", "gazetteer", "swissnames"})
GEOCODER_ID = "geoadmin-searchserver"
GEOCODER_VERSION = 2
SEARCH_WORD_LIMIT = 10
_TRAILING_COUNTRY = re.compile(
    r"(?:,\s*)?(?:switzerland|schweiz|suisse|svizzera)\s*$",
    re.IGNORECASE,
)
_STREET_WITH_POSTAL = re.compile(
    r"^(?P<head>.+)\s+(?P<num>\d{1,4}[a-zA-Z]?)\s+(?P<plz>\d{4})\s+(?P<city>.+)$"
)
_STREET_ONLY = re.compile(r"^(?P<head>.+?)\s+(?P<num>\d{1,4}[a-zA-Z]?)$")
_POSTAL_CITY = re.compile(r"^(?P<plz>\d{4})\s+(?P<city>.+)$")
_POSTAL_ONLY = re.compile(r"^(?P<plz>\d{4})$")
_STREET_PREPOSITIONS = frozenset(
    {
        "am",
        "an",
        "auf",
        "aus",
        "beim",
        "der",
        "des",
        "die",
        "im",
        "in",
        "ob",
        "unter",
        "vom",
        "von",
        "vor",
        "zu",
        "zum",
        "zur",
    }
)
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


def geocode_search_text(address: str) -> str:
    """Search text for geo.admin.ch.

    Venue-prefixed strings such as ``Kirche St. Jakob, Stauffacherstrasse 34,
    8004 Zürich`` are reduced to street, house number, and postal locality.
    SearchServer rejects ``searchText`` with more than 10 words, so a string
    that still has no street is shortened to that limit.
    """
    text = _TRAILING_COUNTRY.sub("", collapse_whitespace(address)).strip(" ,")
    parts = [part.strip(" ,") for part in text.split(",") if part.strip(" ,")]
    extracted = _extract_street_postal(parts)
    if extracted:
        return extracted
    words = text.split(" ")
    if len(words) > SEARCH_WORD_LIMIT:
        return " ".join(words[-SEARCH_WORD_LIMIT:])
    return text


def _extract_street_postal(parts: list[str]) -> str | None:
    for part in parts:
        match = _STREET_WITH_POSTAL.match(part)
        if match:
            street = _street_name(match.group("head"))
            return (
                f"{street} {match.group('num')}, "
                f"{match.group('plz')} {match.group('city')}"
            )

    street = None
    for part in parts:
        match = _STREET_ONLY.match(part)
        if match:
            street = f"{match.group('head')} {match.group('num')}"
    if street is None:
        return None
    postal = _postal_locality(parts)
    if postal is None:
        return None
    return f"{street}, {postal}"


def _postal_locality(parts: list[str]) -> str | None:
    for index in range(len(parts) - 1, -1, -1):
        part = parts[index]
        postal_city = _POSTAL_CITY.match(part)
        if postal_city:
            return f"{postal_city.group('plz')} {postal_city.group('city')}"
        if _POSTAL_ONLY.match(part):
            city = _city_before(parts, index)
            if city:
                return f"{part} {city}"
    return None


def _city_before(parts: list[str], postal_index: int) -> str | None:
    city = None
    for part in reversed(parts[:postal_index]):
        if _STREET_ONLY.match(part) or _STREET_WITH_POSTAL.match(part):
            break
        if any(character.isdigit() for character in part):
            break
        city = part
    return city


def _street_name(head: str) -> str:
    words = head.split(" ")
    if len(words) <= 1:
        return head
    kept = [words[-1]]
    index = len(words) - 2
    while index >= 0 and words[index].casefold() in _STREET_PREPOSITIONS:
        kept.append(words[index])
        index -= 1
    if index < 0:
        return head
    return " ".join(reversed(kept))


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
