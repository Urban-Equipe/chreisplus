from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal, Protocol

from chreisplus.issues import RecordIssue

# A Ressource has no address field of its own: its source may still map
# ``adresse`` to place it, and the pipeline drops the address afterwards.
GEOCODE_ENTITY_TYPES = frozenset(
    {"treffpunkt", "aktivitaet", "organisation", "ressource"}
)
ALLOWED_ORIGINS = frozenset({"address", "gazetteer", "swissnames"})
GEOCODER_ID = "geoadmin-searchserver"
# 4: streets without designator ("Neumarkt 4"), house-number ranges, cleaned
# address strings, and results checked against the queried street. Cache
# entries of older versions are not read again.
GEOCODER_VERSION = 4
SEARCH_WORD_LIMIT = 10
# "CH-8006 Zürich" is a postal code with a country prefix.
_COUNTRY_POSTAL_PREFIX = re.compile(r"\bCH-(?=\d{4}\b)", re.IGNORECASE)
_TRAILING_COUNTRY = re.compile(
    r"(?:,\s*)?(?:switzerland|schweiz|suisse|svizzera)\s*$",
    re.IGNORECASE,
)
_COUNTRY_PART = re.compile(r"^(?:switzerland|schweiz|suisse|svizzera)$", re.IGNORECASE)
_LINE_BREAKS = re.compile(r"\s*[\r\n]+\s*")
# A leading one-word label such as "Ort: …" or "Adresse: …".
_LEADING_LABEL = re.compile(r"^[^\W\d_]{2,20}\s*:\s*(?P<rest>[^\s/].*)$")
_ANY_LABEL = re.compile(r"(?:^|[\s,])[^\W\d_]{2,20}\s*:(?:\s|$)")
_PARENTHETICAL = re.compile(r"\s*\([^()]*\)")
# "16-18", "16 – 18", "16/18", "268 & 270" → "16-18"; the first number is
# searched, then the last.
_NUMBER_RANGE = re.compile(
    r"(?<=\d)([a-zA-Z]?)(?:\s*[-–—/+&]\s*|\s+und\s+)(?=\d)", re.IGNORECASE
)
_NUM = r"(?P<num>\d{1,4}[a-zA-Z]?)(?:-(?P<last>\d{1,4}[a-zA-Z]?))?"
_STREET_WITH_POSTAL = re.compile(
    rf"^(?P<head>.+)\s+{_NUM}\s+(?P<plz>\d{{4}})\s+(?P<city>\D.*)$"
)
_STREET_ONLY = re.compile(rf"^(?P<head>.+)\s+{_NUM}$")
# "Hertensteinstrasse 20 im Provisorium": a lowercase remark after the number.
_STREET_WITH_REMARK = re.compile(
    rf"^(?P<head>.+?)\s+{_NUM}\s+(?P<tail>[a-zäöüàâçéèêëîïôûù].*)$"
)
_POSTAL_CITY = re.compile(r"^(?P<plz>\d{4})\s+(?P<city>.+)$")
_POSTAL_ONLY = re.compile(r"^(?P<plz>\d{4})$")
# A house number in a folded geocoder label: "4", "56a", "6p3" (= "6.3").
_LABEL_NUMBER = re.compile(r"\d{1,4}[a-z]?(?:p\d+)?")
# A capitalised name word: "Neumarkt", "Ey", "St.", "Zäune", "Orion-Park".
_NAME_WORD = re.compile(r"[^\W\d_]+(?:[-'’.][^\W\d_]+)*\.?")
_STREET_PREPOSITIONS = frozenset(
    {
        "al",
        "alla",
        "am",
        "an",
        "au",
        "auf",
        "aus",
        "aux",
        "beim",
        "da",
        "de",
        "dei",
        "del",
        "della",
        "delle",
        "der",
        "des",
        "di",
        "die",
        "du",
        "im",
        "in",
        "la",
        "le",
        "les",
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
# A street token has a stem plus one of these endings ("Langstrasse", "Rennweg").
_STREET_SUFFIXES = (
    "strasse",
    "gässli",
    "gassli",
    "gasse",
    "platz",
    "allee",
    "allée",
    "quai",
    "graben",
    "brücke",
    "bruecke",
    "steig",
    "stieg",
    "weg",
)
_STREET_LEADING = frozenset(
    {
        "allee",
        "allée",
        "avenue",
        "boulevard",
        "chemin",
        "corso",
        "impasse",
        "passage",
        "piazza",
        "place",
        "quai",
        "route",
        "rue",
        "sentier",
        "strada",
        "via",
        "viale",
        "vicolo",
    }
)
_STREET_ADJECTIVES = frozenset(
    {
        "alte",
        "aussere",
        "äussere",
        "grande",
        "grand",
        "grosse",
        "hintere",
        "hohe",
        "innere",
        "kleine",
        "kurze",
        "lange",
        "mittlere",
        "neue",
        "nouvelle",
        "nouveau",
        "obere",
        "petit",
        "petite",
        "untere",
        "vieux",
        "vieille",
        "vordere",
    }
)
# Numbered rooms and halls are not house numbers ("Saal 2", "Halle 3").
_NOT_STREET_NOUNS = frozenset(
    {
        "aula",
        "bar",
        "block",
        "bus",
        "büro",
        "buero",
        "club",
        "eingang",
        "etage",
        "foyer",
        "geschoss",
        "gleis",
        "gruppe",
        "halle",
        "haus",
        "klasse",
        "kreis",
        "linie",
        "lokal",
        "nr",
        "nummer",
        "raum",
        "saal",
        "salle",
        "sporthalle",
        "sektor",
        "stock",
        "tor",
        "trakt",
        "tram",
        "turnhalle",
        "zimmer",
        "zone",
    }
)
# Compound room names ("Kursraum 426", "Kirchgemeindesaal 2").
_NOT_STREET_ENDINGS = ("raum", "saal", "säli", "halle", "zimmer")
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
    points: tuple[tuple[float, float], ...] = ()


class Geocoder(Protocol):
    def geocode(self, address: str) -> GeoLookup: ...


def collapse_whitespace(address: str) -> str:
    return re.sub(r"\s+", " ", address.strip())


def clean_address(address: str) -> str:
    """Tidy an address string for storage, display, and search.

    Line breaks become comma separators, runs of whitespace collapse, a
    leading one-word label ("Ort: …", "Adresse: …") is dropped, and a
    comma segment that repeats an earlier one is removed
    ("Schmiede Wiedikon, Schmiede Wiedikon, 8003 Zürich"). A string with
    several labels ("Start: GZ Hottingen, Ende: Klus Park") keeps them.
    """
    text = collapse_whitespace(_LINE_BREAKS.sub(", ", address.strip()))
    label = _LEADING_LABEL.match(text)
    if label and not _ANY_LABEL.search(label.group("rest")):
        text = label.group("rest")
    segments: list[str] = []
    seen: set[str] = set()
    for segment in text.split(","):
        segment = segment.strip()
        key = segment.casefold()
        if not segment or key in seen:
            continue
        seen.add(key)
        segments.append(segment)
    return ", ".join(segments)


@dataclass(frozen=True)
class AddressQuery:
    """What is sent to the geocoder for one address string.

    ``street`` and ``number`` are set when the string names a street with a
    house number; results must then match that street and number.
    """

    text: str
    street: str | None = None
    number: str | None = None
    postal: str | None = None
    locality: str | None = None
    # Last number of a range ("Stampfenbachstrasse 116-130" → "130").
    last_number: str | None = None

    def searches(self) -> tuple[tuple[str, str | None], ...]:
        """(search text, expected house number) pairs, tried in order.

        A locality that is not the postal locality ("8046 Seebach",
        "Örlike") makes the search fail, so a street is tried again
        without it: with the postal code alone, or bare when there is none.
        A house-number range is tried with its first, then its last number.
        """
        if not self.street or not self.number:
            return ((self.text, None),)
        numbers = [self.number]
        if self.last_number and self.last_number != self.number:
            numbers.append(self.last_number)
        rows: list[tuple[str, str | None]] = []
        for number in numbers:
            rows.append(
                (_compose(self.street, number, self.postal, self.locality), number)
            )
            if self.locality:
                rows.append((_compose(self.street, number, self.postal, None), number))
        return tuple(dict.fromkeys(rows))


def _compose(street: str, number: str, postal: str | None, locality: str | None) -> str:
    if postal and locality:
        return f"{street} {number}, {postal} {locality}"
    if postal:
        return f"{street} {number}, {postal}"
    if locality:
        return f"{street} {number}, {locality}"
    return f"{street} {number}"


def geocode_search_text(address: str) -> str:
    """Search text for geo.admin.ch.

    Venue-prefixed strings such as ``Kirche St. Jakob, Stauffacherstrasse 34,
    8004 Zürich`` are reduced to street, house number, and postal locality.
    SearchServer rejects ``searchText`` with more than 10 words, so a string
    that still has no street is shortened to that limit.
    """
    return parse_address(address).text


def parse_address(address: str) -> AddressQuery:
    text = _search_cleanup(address)
    parts = [part.strip(" ,") for part in text.split(",") if part.strip(" ,")]
    parts = [part for part in parts if not _COUNTRY_PART.match(part)]
    extracted = _extract_street_postal(parts)
    if extracted:
        return extracted
    text = ", ".join(parts)
    words = text.split(" ")
    if len(words) > SEARCH_WORD_LIMIT:
        return AddressQuery(text=" ".join(words[-SEARCH_WORD_LIMIT:]))
    return AddressQuery(text=text)


_POSTCODE_TOWN = re.compile(r"\b[1-9]\d{3}\s+[A-ZÄÖÜ]")


def address_or_none(value: object) -> str | None:
    """``value`` when it names a street with a number or a postcode, else None.

    Venue fields mix real addresses with room notes ("Saal, 1. OG"); only the
    former may stand in for a record's address.
    """
    if not isinstance(value, str):
        return None
    text = clean_address(value)
    if not text:
        return None
    query = parse_address(text)
    if (query.street and query.number) or _POSTCODE_TOWN.search(text):
        return text
    return None


def _search_cleanup(address: str) -> str:
    text = clean_address(address)
    text = collapse_whitespace(_PARENTHETICAL.sub(" ", text))
    text = _TRAILING_COUNTRY.sub("", text).strip(" ,")
    text = _COUNTRY_POSTAL_PREFIX.sub("", text)
    text = _NUMBER_RANGE.sub(r"\1-", text)
    return text


@dataclass(frozen=True)
class _StreetCandidate:
    street: str
    number: str
    designator: bool
    postal: str | None = None
    locality: str | None = None
    last_number: str | None = None


def _extract_street_postal(parts: list[str]) -> AddressQuery | None:
    candidates = [
        (index, candidate)
        for index, part in enumerate(parts)
        if (candidate := _street_candidate(part)) is not None
    ]
    if not candidates:
        return None
    # A designated street ("…strasse 5") beats a bare "<Name> <number>".
    designated = [row for row in candidates if row[1].designator]
    index, chosen = (designated or candidates)[-1]
    postal = chosen.postal
    locality = chosen.locality
    if postal is None:
        postal_locality = _postal_locality(parts)
        if postal_locality is not None:
            postal, locality = postal_locality
        else:
            locality = _locality_after(parts, index)
    return AddressQuery(
        text=_compose(chosen.street, chosen.number, postal, locality),
        street=chosen.street,
        number=chosen.number,
        postal=postal,
        locality=locality or None,
        last_number=chosen.last_number,
    )


def _locality_after(parts: list[str], street_index: int) -> str | None:
    """Place name after the street when there is no postal code.

    ``Stauffacherstrasse 34, Zürich`` → ``Zürich``.
    """
    if street_index != len(parts) - 2:
        return None
    place = parts[-1]
    return place if _is_place_name(place) else None


def _street_candidate(part: str) -> _StreetCandidate | None:
    match = _STREET_WITH_POSTAL.match(part)
    if match:
        found = _street_from_head(match.group("head"), whole_part=False)
        if found is None:
            return None
        street, designator = found
        return _StreetCandidate(
            street=street,
            number=match.group("num"),
            designator=designator,
            postal=match.group("plz"),
            locality=match.group("city"),
            last_number=match.group("last"),
        )
    match = _STREET_ONLY.match(part) or _STREET_WITH_REMARK.match(part)
    if not match:
        return None
    found = _street_from_head(match.group("head"), whole_part=True)
    if found is None:
        return None
    street, designator = found
    return _StreetCandidate(
        street=street,
        number=match.group("num"),
        designator=designator,
        last_number=match.group("last"),
    )


def _street_from_head(head: str, *, whole_part: bool) -> tuple[str, bool] | None:
    """Street name at the end of ``head`` and whether it has a designator.

    A designated street ("Langstrasse", "Rue de la Gare") may follow a venue
    prefix, which is dropped. A street without designator ("Neumarkt",
    "In der Ey", "Neue Hard") is accepted when it is the whole comma part,
    when it starts with a preposition or adjective, or when it stands right
    before the postal code ("Stadtgärtnerei Sackzelg 27 8047 Zürich").
    Numbered rooms ("Saal 2", "Kursraum 426") are never streets.
    """
    words = head.split(" ")
    if not words or _is_not_street_noun(words[-1]):
        return None
    if any(character.isdigit() for character in words[-1]):
        return None
    designator = _designator_index(words)
    if designator is not None:
        # "Rue de la Gare" may go on after its designator; "Limmatstrasse
        # 268 &" is not a street name.
        if not all(_NAME_WORD.fullmatch(word) for word in words[designator + 1 :]):
            return None
        street = " ".join(words[_street_core_start(words) :])
        # "Einfang-/Wehntalerstrasse 447": the number belongs to the last.
        street = street.rsplit("/", 1)[-1].strip()
        return (street, True) if street else None
    if not _is_name_word(words[-1]):
        return None
    start = _street_core_start(words)
    if start == 0 and whole_part:
        return head, False
    if start < len(words) - 1 or not whole_part:
        return " ".join(words[start:]), False
    return None


def _is_name_word(word: str) -> bool:
    return bool(_NAME_WORD.fullmatch(word)) and word[0].isupper()


def _is_not_street_noun(word: str) -> bool:
    token = _token(word)
    if token in _NOT_STREET_NOUNS:
        return True
    return any(
        len(token) > len(ending) and token.endswith(ending)
        for ending in _NOT_STREET_ENDINGS
    )


def _postal_locality(parts: list[str]) -> tuple[str, str | None] | None:
    for index in range(len(parts) - 1, -1, -1):
        part = parts[index]
        postal_city = _POSTAL_CITY.match(part)
        if postal_city:
            return postal_city.group("plz"), postal_city.group("city")
        if _POSTAL_ONLY.match(part):
            return part, _city_before(parts, index)
    return None


def _city_before(parts: list[str], postal_index: int) -> str | None:
    """Place name right before a bare postal code ("Zürich, 8005").

    A remark ("im Innenhof des alten Zeughaus, 8004") is not a place.
    """
    city = None
    for part in reversed(parts[:postal_index]):
        if not _is_place_name(part):
            break
        city = part
    return city


def _is_place_name(part: str) -> bool:
    words = part.split(" ")
    return len(words) <= 3 and all(_is_name_word(word) for word in words)


def _token(word: str) -> str:
    return word.casefold().strip(".")


def _is_preposition(word: str) -> bool:
    return _token(word) in _STREET_PREPOSITIONS


def _is_adjective(word: str) -> bool:
    return _token(word) in _STREET_ADJECTIVES


def _is_street_suffix(word: str) -> bool:
    token = _token(word)
    return any(
        len(token) > len(suffix) and token.endswith(suffix)
        for suffix in _STREET_SUFFIXES
    )


def _designator_index(words: list[str]) -> int | None:
    for index in range(len(words) - 1, -1, -1):
        word = words[index]
        if _is_street_suffix(word) or _token(word) in _STREET_LEADING:
            return index
    return None


def _street_core_start(words: list[str]) -> int:
    """Index where the street name starts inside a venue-prefixed head."""
    start = _designator_index(words)
    if start is None:
        start = len(words) - 1
    while start > 0 and (
        _is_preposition(words[start - 1]) or _is_adjective(words[start - 1])
    ):
        start -= 1
    return start


def fold_address_text(text: str) -> str:
    """Lowercase ASCII words for comparing a query with a geocoder label."""
    text = re.sub(r"<[^>]*>", " ", text).casefold()
    for umlaut, replacement in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        text = text.replace(umlaut, replacement)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(
        character for character in text if not unicodedata.combining(character)
    )
    # Sub-entrances such as "6.3" are their own house number, not "6".
    text = re.sub(r"(?<=\d)\.(?=\d)", "p", text)
    text = re.sub(r"[^a-z0-9]+", " ", text)
    text = re.sub(r"\bsankt\b", "st", text)
    text = re.sub(r"str\b", "strasse", text)
    return collapse_whitespace(text)


@dataclass(frozen=True)
class AddressLabel:
    """Street names, house number, and trailing words of a geocoder label."""

    names: frozenset[str]
    number: str
    rest: tuple[str, ...]


def parse_address_label(label: str) -> AddressLabel | None:
    """Split ``Neumarkt 4 <b>8001 Zürich</b>`` into street and number.

    Bilingual streets are written ``Rue du Marché-Neuf / Neumarktstrasse 4``;
    both names count. Names are folded and spaceless ("Orion-Strasse" =
    "Orionstrasse").
    """
    plain = re.sub(r"<[^>]*>", " ", label)
    alternatives = [alt for alt in re.split(r"\s+/\s+", plain) if alt.strip()]
    if not alternatives:
        return None
    tokens = fold_address_text(alternatives[-1]).split(" ")
    for index, token in enumerate(tokens):
        if index == 0 or not _LABEL_NUMBER.fullmatch(token):
            continue
        names = {"".join(tokens[:index])}
        names.update(
            fold_address_text(alt).replace(" ", "") for alt in alternatives[:-1]
        )
        return AddressLabel(frozenset(names), token, tuple(tokens[index + 1 :]))
    return None


def label_street_matches(
    label: AddressLabel, street: str, postal: str | None = None
) -> bool:
    """Same street, or one typo away inside the queried postal code.

    "Schaffauserstrasse 463, 8052" is "Schaffhauserstrasse 463 8052 Zürich";
    without the postal code a one-letter difference is another street
    ("Bergstrasse" / "Burgstrasse").
    """
    want = fold_address_text(street).replace(" ", "")
    if not want:
        return False
    if want in label.names:
        return True
    if postal is None or postal not in label.rest or len(want) < 10:
        return False
    return any(_within_one_edit(want, name) for name in label.names)


def address_label_matches(
    label: str, street: str, number: str, postal: str | None = None
) -> bool:
    """True when a geocoder label names ``street`` with exactly ``number``."""
    parsed = parse_address_label(label)
    if parsed is None:
        return False
    want_number = fold_address_text(number).replace(" ", "")
    return parsed.number == want_number and label_street_matches(parsed, street, postal)


def house_number_distance(
    label: str, street: str, number: str, postal: str | None = None
) -> int | None:
    """Distance between house numbers on the same street, else None.

    "Augustinergasse 3" is 2 away from a queried "Augustinergasse 1";
    "Rautistrasse 365c" is 0 away from "Rautistrasse 365".
    """
    parsed = parse_address_label(label)
    if parsed is None or not label_street_matches(parsed, street, postal):
        return None
    have = re.match(r"\d+", parsed.number)
    want = re.match(r"\d+", number)
    if have is None or want is None:
        return None
    return abs(int(have.group()) - int(want.group()))


def label_street_in_text(label: str, text: str) -> bool:
    """True when the street of an address label is named in ``text``.

    "Bahnhofplatz 3 8001 Zürich" fits "Bahnhofplatz, 8001 Zürich";
    "Obmannamtsgasse 2 8001 Zürich" does not fit "Saal 2, GZ, 8001 Zürich".
    """
    parsed = parse_address_label(label)
    if parsed is None:
        return False
    haystack = fold_address_text(text).replace(" ", "")
    return any(name and name in haystack for name in parsed.names)


def _within_one_edit(left: str, right: str) -> bool:
    if left == right:
        return True
    if abs(len(left) - len(right)) > 1:
        return False
    if len(left) > len(right):
        left, right = right, left
    for index, (a, b) in enumerate(zip(left, right)):
        if a == b:
            continue
        if len(left) == len(right):
            return left[index + 1 :] == right[index + 1 :]
        return left[index:] == right[index + 1 :]
    return True


def normalize_address_key(address: str) -> str:
    return clean_address(unicodedata.normalize("NFKC", address)).casefold()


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
