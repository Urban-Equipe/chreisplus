from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from chreisplus.transform.zielgruppen_map import ZIELGRUPPEN

ZURICH = ZoneInfo("Europe/Zurich")
MIXED_TIME_TOLERANCE_S = 30 * 60

NAME_JACCARD_MIN = 0.8
MATCH_RADIUS_M = 200
METRES_PER_DEGREE = 111_320
STOPWORDS = frozenset(
    {
        "spielplatz",
        "park",
        "treff",
        "treffpunkt",
        "quartiertreff",
        "jugendtreff",
        "gz",
    }
)
STREET_CANON = "str"


def _fold_text(titel_de: str) -> str:
    nfkd = unicodedata.normalize("NFKD", titel_de)
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    lowered = stripped.lower().replace("ß", "ss").replace("_", " ")
    spaced = re.sub(r"[^\w]+", " ", lowered, flags=re.UNICODE)
    return re.sub(r"\s+", " ", spaced).strip()


def name_tokens(titel_de: str) -> frozenset[str]:
    tokens: list[str] = []
    for raw in _fold_text(titel_de).split(" "):
        if not raw:
            continue
        token = STREET_CANON if raw in {"str", "strasse"} else raw
        if token in STOPWORDS:
            continue
        tokens.append(token)
    return frozenset(tokens)


def names_match(a: str, b: str) -> bool:
    left = name_tokens(a)
    right = name_tokens(b)
    if not left or not right:
        return False
    union = left | right
    return len(left & right) / len(union) >= NAME_JACCARD_MIN


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(h)))


def grid_cell(lat: float, lon: float) -> tuple[int, int]:
    lat_cell = math.floor(lat * METRES_PER_DEGREE / MATCH_RADIUS_M)
    lon_cell = math.floor(
        lon * METRES_PER_DEGREE * math.cos(math.radians(lat)) / MATCH_RADIUS_M
    )
    return (lat_cell, lon_cell)


def neighbour_cells(cell: tuple[int, int]) -> set[tuple[int, int]]:
    i, j = cell
    return {(i + di, j + dj) for di in (-1, 0, 1) for dj in (-1, 0, 1)}


def _finite_pair(doc: dict) -> tuple[float, float] | None:
    lat, lon = doc.get("lat"), doc.get("lon")
    if (
        isinstance(lat, (int, float))
        and isinstance(lon, (int, float))
        and math.isfinite(lat)
        and math.isfinite(lon)
    ):
        return (float(lat), float(lon))
    return None


def place_coords(
    doc: dict,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> tuple[float, float] | None:
    own = _finite_pair(doc)
    if own is not None:
        return own
    tid = doc.get("treffpunkt_id")
    if isinstance(tid, str) and treffpunkte_by_id and tid in treffpunkte_by_id:
        return _finite_pair(treffpunkte_by_id[tid])
    return None


def places_match(
    a: dict,
    b: dict,
    *,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> bool:
    if a.get("entitaet") == "ressource" and b.get("entitaet") == "ressource":
        ta, tb = a.get("treffpunkt_id"), b.get("treffpunkt_id")
        if isinstance(ta, str) and isinstance(tb, str) and ta and tb:
            return ta == tb
    pa = place_coords(a, treffpunkte_by_id)
    pb = place_coords(b, treffpunkte_by_id)
    if pa is None or pb is None:
        return False
    return haversine_m(pa[0], pa[1], pb[0], pb[1]) <= MATCH_RADIUS_M


_DATE_ONLY_START = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _start_has_clock(value: object) -> bool:
    if not isinstance(value, str) or not value:
        return False
    if _DATE_ONLY_START.fullmatch(value):
        return False
    return "T" in value or " " in value.strip()


def _parse_dt(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZURICH)
    return dt.astimezone(ZURICH)


def _parse_rrule(value: object) -> dict[str, str] | None:
    if not isinstance(value, str) or not value.strip():
        return None
    body = value.removeprefix("RRULE:").strip()
    out: dict[str, str] = {}
    for part in body.split(";"):
        if "=" not in part:
            continue
        key, raw = part.split("=", 1)
        out[key.strip().upper()] = raw.strip()
    return out or None


def _byday_set(parsed: dict[str, str]) -> set[str]:
    raw = parsed.get("BYDAY", "")
    return {item.strip().upper() for item in raw.split(",") if item.strip()}


def _rrule_key(parsed: dict[str, str]) -> tuple:
    byday = tuple(sorted(_byday_set(parsed)))
    return (
        parsed.get("FREQ", ""),
        parsed.get("INTERVAL", "1"),
        byday,
        parsed.get("BYHOUR", ""),
        parsed.get("BYMINUTE", ""),
        parsed.get("BYMONTHDAY", ""),
        parsed.get("UNTIL", ""),
        parsed.get("COUNT", ""),
    )


def times_match(a: dict, b: dict) -> bool:
    ra, rb = _parse_rrule(a.get("wiederholung")), _parse_rrule(b.get("wiederholung"))
    sa, sb = _parse_dt(a.get("start")), _parse_dt(b.get("start"))
    ea, eb = _parse_dt(a.get("ende")), _parse_dt(b.get("ende"))
    if ra and rb:
        return _rrule_key(ra) == _rrule_key(rb)
    if ra and sb:
        return _mixed_dated_rrule(
            sb, ra, _parse_dt(a.get("start")), rrule_start_raw=a.get("start")
        )
    if rb and sa:
        return _mixed_dated_rrule(
            sa, rb, _parse_dt(b.get("start")), rrule_start_raw=b.get("start")
        )
    if sa and ea and sb and eb:
        return sa <= eb and sb <= ea
    if sa and sb:
        return sa.date() == sb.date()
    return False


_WEEKDAY_TO_BYDAY = {
    0: "MO",
    1: "TU",
    2: "WE",
    3: "TH",
    4: "FR",
    5: "SA",
    6: "SU",
}


def _mixed_dated_rrule(
    dated: datetime,
    parsed: dict[str, str],
    rrule_start: datetime | None,
    *,
    rrule_start_raw: object,
) -> bool:
    byday = _byday_set(parsed)
    if not byday:
        return False
    if _WEEKDAY_TO_BYDAY[dated.weekday()] not in byday:
        return False
    if rrule_start is None or not _start_has_clock(rrule_start_raw):
        return True
    delta = abs(
        (dated.hour * 3600 + dated.minute * 60 + dated.second)
        - (rrule_start.hour * 3600 + rrule_start.minute * 60 + rrule_start.second)
    )
    return delta <= MIXED_TIME_TOLERANCE_S


@dataclass(frozen=True)
class Cluster:
    entitaet: str
    survivor_external_id: str
    members: tuple[str, ...]
    status: Literal["merged", "suppressed_manual"]


def titel_de(doc: dict) -> str:
    titel = doc.get("titel")
    if isinstance(titel, dict) and isinstance(titel.get("de"), str):
        return titel["de"]
    return ""


def pair_matches(
    a: dict,
    b: dict,
    *,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> bool:
    if a.get("entitaet") != b.get("entitaet"):
        return False
    if a.get("entitaet") == "organisation":
        return False
    if not names_match(titel_de(a), titel_de(b)):
        return False
    if not places_match(a, b, treffpunkte_by_id=treffpunkte_by_id):
        return False
    if a.get("entitaet") == "aktivitaet":
        return times_match(a, b)
    return True


def _parse_first_seen(doc: dict) -> datetime:
    dt = _parse_dt(doc.get("first_seen"))
    if dt is None:
        return datetime.min.replace(tzinfo=ZURICH)
    return dt


def choose_survivor(docs: list[dict]) -> dict:
    return min(docs, key=lambda d: (_parse_first_seen(d), str(d.get("id", ""))))


class _UnionFind:
    def __init__(self, keys: list[str]) -> None:
        self.parent = {k: k for k in keys}

    def find(self, key: str) -> str:
        while self.parent[key] != key:
            self.parent[key] = self.parent[self.parent[key]]
            key = self.parent[key]
        return key

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def cluster_documents(
    docs: list[dict],
    *,
    treffpunkte_by_id: dict[str, dict] | None = None,
) -> list[Cluster]:
    by_type: dict[str, list[dict]] = {}
    for doc in docs:
        ent = doc.get("entitaet")
        if not isinstance(ent, str) or ent == "organisation":
            continue
        eid = doc.get("external_id")
        if not isinstance(eid, str):
            continue
        by_type.setdefault(ent, []).append(doc)
    clusters: list[Cluster] = []
    for ent, group in by_type.items():
        buckets: dict[tuple[int, int], list[dict]] = {}
        no_geo: list[dict] = []
        by_treffpunkt: dict[str, list[dict]] = {}
        for doc in group:
            if ent == "ressource":
                tid = doc.get("treffpunkt_id")
                if isinstance(tid, str) and tid:
                    by_treffpunkt.setdefault(tid, []).append(doc)
            coords = place_coords(doc, treffpunkte_by_id)
            if coords is None and ent == "ressource":
                no_geo.append(doc)
                continue
            if coords is None:
                continue
            buckets.setdefault(grid_cell(coords[0], coords[1]), []).append(doc)
        uf = _UnionFind(
            [
                str(d["external_id"])
                for d in group
                if isinstance(d.get("external_id"), str)
            ]
        )
        for cell, members in buckets.items():
            candidates: list[dict] = []
            for neigh in neighbour_cells(cell):
                candidates.extend(buckets.get(neigh, []))
            seen: set[tuple[str, str]] = set()
            for left in members:
                for right in candidates:
                    ka, kb = str(left["external_id"]), str(right["external_id"])
                    if ka >= kb:
                        continue
                    pair = (ka, kb)
                    if pair in seen:
                        continue
                    seen.add(pair)
                    if pair_matches(left, right, treffpunkte_by_id=treffpunkte_by_id):
                        uf.union(ka, kb)
        for members in by_treffpunkt.values():
            for i, left in enumerate(members):
                for right in members[i + 1 :]:
                    if pair_matches(left, right, treffpunkte_by_id=treffpunkte_by_id):
                        uf.union(str(left["external_id"]), str(right["external_id"]))
        if ent == "ressource":
            for i, left in enumerate(no_geo):
                for right in no_geo[i + 1 :]:
                    if pair_matches(left, right, treffpunkte_by_id=treffpunkte_by_id):
                        uf.union(str(left["external_id"]), str(right["external_id"]))
        grouped: dict[str, list[dict]] = {}
        for doc in group:
            eid = str(doc["external_id"])
            grouped.setdefault(uf.find(eid), []).append(doc)
        for members in grouped.values():
            if len(members) < 2:
                continue
            survivor = choose_survivor(members)
            status: Literal["merged", "suppressed_manual"] = (
                "suppressed_manual"
                if any(m.get("manuell_bearbeitet") is True for m in members)
                else "merged"
            )
            clusters.append(
                Cluster(
                    entitaet=ent,
                    survivor_external_id=str(survivor["external_id"]),
                    members=tuple(sorted(str(m["external_id"]) for m in members)),
                    status=status,
                )
            )
    return clusters


def remap_treffpunkt_ids(docs: list[dict], clusters: list[Cluster]) -> None:
    loser_to_survivor: dict[str, str] = {}
    by_ext = {
        str(d["external_id"]): d for d in docs if isinstance(d.get("external_id"), str)
    }
    for cluster in clusters:
        if cluster.entitaet != "treffpunkt":
            continue
        members = [by_ext[key] for key in cluster.members if key in by_ext]
        if cluster.status == "suppressed_manual":
            published = [
                doc for doc in members if doc.get("manuell_bearbeitet") is True
            ]
            unpublished = [
                doc for doc in members if doc.get("manuell_bearbeitet") is not True
            ]
            if not published:
                continue
            target_id = str(choose_survivor(published)["id"])
            for auto in unpublished:
                auto_id = auto.get("id")
                if isinstance(auto_id, str) and auto_id:
                    loser_to_survivor[auto_id] = target_id
            continue
        survivor = by_ext[cluster.survivor_external_id]
        survivor_id = str(survivor["id"])
        for member_key in cluster.members:
            if member_key == cluster.survivor_external_id:
                continue
            loser_id = str(by_ext[member_key]["id"])
            loser_to_survivor[loser_id] = survivor_id
    for doc in docs:
        if doc.get("entitaet") not in {"aktivitaet", "ressource"}:
            continue
        tid = doc.get("treffpunkt_id")
        if isinstance(tid, str) and tid in loser_to_survivor:
            doc["treffpunkt_id"] = loser_to_survivor[tid]


LICENSE_RANK = {
    "cc0": 1,
    "cc-by": 2,
    "cc-by-sa": 3,
    "unklar": 4,
    "proprietaer": 5,
}

IDENTITY_KEYS = ("id", "slug", "source", "source_url", "external_id")
NAMED_MERGE_KEYS = frozenset(
    {
        *IDENTITY_KEYS,
        "first_seen",
        "manuell_bearbeitet",
        "titel",
        "beschreibung",
        "kategorien",
        "zielgruppen",
        "merkmale",
        "oeffnungszeiten",
        "bilder",
        "kontakt",
        "weblokalisierung",
        "adresse",
        "lat",
        "lon",
        "quartier",
        "kreis",
        "ausserhalb_perimeter",
        "start",
        "ende",
        "wiederholung",
        "treffpunkt_id",
        "lizenz",
        "quellen",
    }
)

_WEEKDAYS = (
    "montag",
    "dienstag",
    "mittwoch",
    "donnerstag",
    "freitag",
    "samstag",
    "sonntag",
)


def _fold_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _stricter_license(values: list[str]) -> str:
    return max(values, key=lambda v: LICENSE_RANK.get(v, LICENSE_RANK["unklar"]))


def provenance(members: list[dict]) -> list[dict]:
    rows = []
    for doc in members:
        rows.append(
            {
                "source": doc["source"],
                "source_url": doc["source_url"],
                "external_id": doc["external_id"],
                "lizenz": doc.get("lizenz", "unklar"),
            }
        )
    return sorted(rows, key=lambda row: row["external_id"])


def _fold_equal_substring_concat(texts: list[str]) -> str:
    folded = [_fold_ws(text) for text in texts]
    if all(item == folded[0] for item in folded):
        return texts[0]
    longest = max(texts, key=lambda t: (len(_fold_ws(t)), t == texts[0]))
    if all(_fold_ws(longest).find(_fold_ws(t)) >= 0 for t in texts):
        return longest
    unique: list[str] = []
    seen: set[str] = set()
    for text in texts:
        key = _fold_ws(text)
        if key in seen:
            continue
        seen.add(key)
        unique.append(text)
    return "\n\n".join(unique)


def _localized_maps(docs: list[dict], field: str) -> list[dict]:
    maps: list[dict] = []
    for doc in docs:
        value = doc.get(field)
        if isinstance(value, dict):
            maps.append(value)
    return maps


def _merge_localized(maps: list[dict], *, keep_de: str | None = None) -> dict | None:
    locales: list[str] = []
    seen: set[str] = set()
    for item in maps:
        for locale in item:
            if locale not in seen:
                seen.add(locale)
                locales.append(locale)
    if keep_de is not None and "de" not in seen:
        locales.insert(0, "de")
    if not locales:
        return None
    out: dict[str, str] = {}
    for locale in locales:
        texts = [item[locale] for item in maps if isinstance(item.get(locale), str)]
        if not texts:
            continue
        out[locale] = _fold_equal_substring_concat(texts)
    if keep_de is not None:
        out["de"] = keep_de
    return out or None


def _ordered_members(survivor: dict, others: list[dict]) -> list[dict]:
    return [survivor, *sorted(others, key=lambda d: str(d.get("external_id", "")))]


def _merge_beschreibung(survivor: dict, others: list[dict]) -> dict | None:
    return _merge_localized(
        _localized_maps(_ordered_members(survivor, others), "beschreibung")
    )


def _merge_titel(survivor: dict, others: list[dict]) -> dict | None:
    survivor_titel = survivor.get("titel")
    keep_de = (
        survivor_titel["de"]
        if isinstance(survivor_titel, dict)
        and isinstance(survivor_titel.get("de"), str)
        else None
    )
    return _merge_localized(
        _localized_maps(_ordered_members(survivor, others), "titel"),
        keep_de=keep_de,
    )


def _merge_merkmale(docs: list[dict]) -> list[dict] | None:
    grouped: dict[tuple[str, str], dict] = {}
    for doc in docs:
        items = doc.get("merkmale")
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            gruppe = item.get("gruppe")
            bez = item.get("bezeichnung")
            label = bez.get("de") if isinstance(bez, dict) else None
            werte = item.get("werte")
            if (
                not isinstance(gruppe, str)
                or not isinstance(label, str)
                or not isinstance(werte, list)
            ):
                continue
            key = (gruppe, label)
            bucket = grouped.setdefault(
                key,
                {"gruppe": gruppe, "bezeichnung": dict(bez), "werte": []},
            )
            for wert in werte:
                if isinstance(wert, str) and wert not in bucket["werte"]:
                    bucket["werte"].append(wert)
    if not grouped:
        return None
    out = []
    for key in sorted(grouped):
        item = grouped[key]
        item["werte"] = sorted(item["werte"])
        out.append(item)
    return out


def _merge_oeffnungszeiten(docs: list[dict]) -> list[dict] | None:
    grouped: dict[str, dict] = {}
    for doc in docs:
        items = doc.get("oeffnungszeiten")
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            bez = item.get("bezeichnung")
            label = bez.get("de") if isinstance(bez, dict) else None
            if not isinstance(label, str):
                continue
            wochentage = item.get("wochentage")
            if not isinstance(wochentage, dict):
                wochentage = {}
            bucket = grouped.setdefault(
                label,
                {"bezeichnung": dict(bez), "wochentage": {}},
            )
            for day, incoming in wochentage.items():
                if day not in _WEEKDAYS:
                    continue
                existing = bucket["wochentage"].get(day)
                if day not in bucket["wochentage"] or (
                    existing in (None, "") and incoming not in (None, "")
                ):
                    bucket["wochentage"][day] = incoming
    if not grouped:
        return None
    return list(grouped.values())


def _merge_bilder(docs: list[dict]) -> list[dict] | None:
    out: list[dict] = []
    seen: set[str] = set()
    for doc in docs:
        items = doc.get("bilder")
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            url = item.get("bild_url")
            quelle = item.get("bild_quelle_url")
            if isinstance(url, str) and url:
                key = url
            elif isinstance(quelle, str) and quelle:
                key = quelle
            else:
                continue
            if key in seen:
                continue
            seen.add(key)
            out.append(dict(item))
    return out or None


def merge_documents(survivor: dict, others: list[dict]) -> dict:
    members = [survivor, *others]
    merged = dict(survivor)
    for key in IDENTITY_KEYS:
        if key in survivor:
            merged[key] = survivor[key]
    merged["first_seen"] = min(members, key=_parse_first_seen)["first_seen"]
    merged["manuell_bearbeitet"] = False
    merged["lizenz"] = _stricter_license(
        [str(m.get("lizenz", "unklar")) for m in members]
    )
    titel = _merge_titel(survivor, others)
    if titel is not None:
        merged["titel"] = titel
    beschreibung = _merge_beschreibung(survivor, others)
    if beschreibung is not None:
        merged["beschreibung"] = beschreibung
    cats: list[str] = []
    for doc in members:
        raw = doc.get("kategorien")
        if isinstance(raw, list):
            for item in raw:
                if isinstance(item, str) and item not in cats:
                    cats.append(item)
    if cats:
        merged["kategorien"] = sorted(cats)
    zielgruppen = {
        item
        for doc in members
        for item in (doc.get("zielgruppen") or [])
        if item in ZIELGRUPPEN
    }
    if zielgruppen:
        merged["zielgruppen"] = sorted(zielgruppen, key=ZIELGRUPPEN.index)
    merkmale = _merge_merkmale(members)
    if merkmale is not None:
        merged["merkmale"] = merkmale
    oeffnungszeiten = _merge_oeffnungszeiten(members)
    if oeffnungszeiten is not None:
        merged["oeffnungszeiten"] = oeffnungszeiten
    bilder = _merge_bilder(members)
    if bilder is not None:
        merged["bilder"] = bilder
    phones: list[str] = []
    kontakt = (
        dict(survivor.get("kontakt") or {})
        if isinstance(survivor.get("kontakt"), dict)
        else {}
    )
    for doc in members:
        block = doc.get("kontakt")
        if not isinstance(block, dict):
            continue
        for phone in block.get("telefonnummern") or []:
            if isinstance(phone, str) and phone not in phones:
                phones.append(phone)
        for field in ("website", "email"):
            if kontakt.get(field) in (None, "") and block.get(field) not in (None, ""):
                kontakt[field] = block[field]
    if phones:
        kontakt["telefonnummern"] = sorted(phones)
    if kontakt:
        merged["kontakt"] = kontakt
    for field in ("weblokalisierung", "adresse"):
        if merged.get(field) in (None, ""):
            for doc in others:
                if doc.get(field) not in (None, ""):
                    merged[field] = doc[field]
                    break
    merged["quellen"] = provenance(members)
    for doc in others:
        for key, value in doc.items():
            if key in NAMED_MERGE_KEYS or value in (None, ""):
                continue
            if key not in merged or merged.get(key) in (None, ""):
                merged[key] = value
    return merged
