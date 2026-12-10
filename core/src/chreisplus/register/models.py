from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, NotRequired, TypedDict


class ConstMappingExpression(TypedDict):
    const: Any


class PathMappingExpression(TypedDict):
    path: str
    transform: NotRequired[str | list[str]]


class ObjectMappingExpression(TypedDict):
    object: dict[str, MappingExpression]
    when: NotRequired[MappingExpression | list[MappingExpression]]


class ListMappingExpression(TypedDict):
    list: list[MappingExpression]


class CoalesceMappingExpression(TypedDict):
    coalesce: list[MappingExpression]


class JoinMappingExpression(TypedDict):
    join: list[MappingExpression]
    separator: str


class LookupMappingExpression(TypedDict):
    lookup: MappingExpression
    values: dict[str, str | float | bool | None]
    default: NotRequired[str | float | bool | None]


class MatchMappingExpression(TypedDict):
    match: MappingExpression
    pattern: str


type MappingExpression = (
    str
    | ConstMappingExpression
    | PathMappingExpression
    | ObjectMappingExpression
    | ListMappingExpression
    | CoalesceMappingExpression
    | JoinMappingExpression
    | LookupMappingExpression
    | MatchMappingExpression
)


@dataclass(frozen=True)
class CrawlEnrichment:
    """Declarative join against a second crawl page.

    ``required`` is an aggregate guard, not a per-record flag: it fails the
    whole source before any upsert when the enrichment page yields no rows, no
    usable join key at all, or matches no primary record. Individual unmatched
    or ambiguous records stay non-fatal warnings.

    ``join_by`` is ``"text"`` (exact key text) or ``"datum"`` (the calendar day
    each key names, for pages that spell the same date differently).
    """

    url: str
    item_selector: str
    selectors: dict[str, str]
    primary_key: str
    enrichment_key: str
    fields: tuple[str, ...]
    required: bool
    join_by: str = "text"


@dataclass(frozen=True)
class CrawlFollow:
    """Declarative per-record fetch of each listing URL.

    ``required`` is an aggregate guard, not a per-record flag: it fails the
    whole source before any upsert when at least one primary record needed a
    GET this run and zero of those GETs succeeded. All-skipped is ok.
    Individual missing URLs or fetch failures stay non-fatal warnings.
    """

    url_field: str
    selectors: dict[str, str]
    exclude: tuple[str, ...]
    required: bool
    # read every detail page on every run, also when the listing is unchanged:
    # for sources whose dates live only on the detail page
    refetch: bool = False


@dataclass(frozen=True)
class GeoBounds:
    min_lat: float
    max_lat: float
    min_lon: float
    max_lon: float


@dataclass(frozen=True)
class MediaLimits:
    max_archive_bytes: int
    max_entries: int
    max_file_bytes: int
    max_total_uncompressed_bytes: int


@dataclass(frozen=True)
class MediaConfig:
    type: str
    url: str
    record_key: str
    path_regex: str
    limit: int
    bild_herkunft: str
    source_url: str
    limits: MediaLimits


@dataclass(frozen=True)
class HttpImagesLimits:
    max_file_bytes: int
    max_entries: int
    max_total_bytes: int


@dataclass(frozen=True)
class HttpImagesMediaConfig:
    type: str
    url_path: str
    limit: int
    bild_herkunft: str
    limits: HttpImagesLimits


@dataclass(frozen=True)
class StaticImageMediaConfig:
    type: str
    file: str
    bild_herkunft: str


@dataclass(frozen=True)
class LocalFotos:
    herkunft: str
    lizenz: str
    urheber: str
    quelle_url: str
    dateien: dict[str, str]
    # key -> (urheber, quelle_url) when a file does not share the block credit
    nachweise: dict[str, tuple[str, str]] = field(default_factory=dict)
    # key -> lizenz when a file does not share the block licence
    lizenzen: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class GeoConfig:
    """Source coordinate policy.

    ``required`` is an aggregate guard, not a per-record flag: a non-empty
    batch that resolves zero coordinates while at least one record stays
    unresolved fails the source before any upsert or state write. A mix of
    resolved and unresolved records stays ok with warnings and geo counts,
    and ``required: false`` writes a fully unresolved batch with null
    coordinates.
    """

    required: bool
    bounds: GeoBounds
    drop_outside: bool = False


@dataclass(frozen=True)
class SplitTermine:
    """Turn one crawled record with a written date list into one per date.

    ``liste`` names the field with the list ("2026 24./31. OKTOBER ...").
    Each copy gets ``karte_datum`` (the date as dd.mm.yyyy, so the date step
    adds the ``zeit`` field's clock) and ``termin_id``: the ``key`` field's
    value and the ISO date, for use as ``external_id``.
    """

    liste: str
    key: str | tuple[str, ...] | None
    # the records are a listing in date order and the dates carry no year
    chronological: bool = False
    # Each line of the list (a <br> or newline break) is one date and keeps its
    # own clock, instead of the day alone.
    lines: bool = False
    # With ``lines``: leave out the lines this regex matches (other places).
    skip_lines: str | None = None


@dataclass(frozen=True)
class SkipRecords:
    """Drop records whose ``field`` matches the regex ``pattern``.

    Or, with ``notice``, a record whose field starts like a notice ("Keine X")
    when X is the field of another record of the run.
    """

    field: str
    pattern: str = ""
    notice: str = ""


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
    mapping: dict[str, MappingExpression]
    kategorien_mapping: dict[str, list[str]] | None
    defaults: dict | None
    lizenz: str
    bildrechte: str
    aktiv: bool
    item_selector: str | None = None
    selectors: dict[str, str] | None = None
    pagination: dict | None = None
    enrichments: tuple[CrawlEnrichment, ...] = ()
    follow: CrawlFollow | None = None
    geo: GeoConfig | None = None
    public_url: str | None = None
    media: MediaConfig | HttpImagesMediaConfig | StaticImageMediaConfig | None = None
    query: str | None = None
    records_path: str | None = None
    json_script_id: str | None = None
    # rest only: dotted path to the next page's URL in each response
    next_link: str | None = None
    adapter_timeout_s: float | None = None
    records: tuple[dict[str, Any], ...] = ()
    zielgruppen_mapping: dict[str, list[str] | str] | None = None
    exclude: tuple[str, ...] = ()
    # raw external ids whose records are dropped before import
    exclude_ids: frozenset[str] = frozenset()
    params: dict[str, str] | None = None
    zeitraum: dict | None = None
    variants: tuple[dict, ...] = ()
    merge: dict | None = None
    # rest only, with records_path: read numbered pages until `next` is empty
    page_param: str | None = None
    fotos: LocalFotos | None = None
    # ics only: IANA zone the feed's wall-clock times really are in.
    zeitzone: str | None = None
    # crawl only: one record per date of a written date list
    split_termine: SplitTermine | None = None
    # crawl only: records left out before any detail page is read
    skip_records: tuple[SkipRecords, ...] = ()
    # crawl only: an empty value in these fields takes the one of the row above
    fill_down: tuple[str, ...] = ()
