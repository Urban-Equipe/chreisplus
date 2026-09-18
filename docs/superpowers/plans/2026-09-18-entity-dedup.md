# Cross-source entity de-duplication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a pipeline run, same-type Treffpunkte, Aktivitäten, and Ressourcen that match on a lenient title and nearby coordinates (Aktivitäten: plus time) publish as one survivor file with unioned content and a `quellen` provenance list.

**Architecture:** Within-source upsert is unchanged. Each successful transform writes an unmerged snapshot to `state/dedup-members.json`. After all due sources, a pure cluster+merge in `transform/dedup.py` plus a store publish pass in `store/dedup.py` keep one file per cluster. The runner skips known loser upserts and attaches `report.dedup`.

**Tech Stack:** Python 3.12, pytest, existing `jsonschema` / `dumps` / `assign_quartier`, Astro detail templates, vitest.

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-18-entity-dedup-design.md`.
- `core/src/chreisplus/` never imports or hardcodes `instance-zuerich/` or source IDs.
- Proof instance for CI remains `core/beispiel-stadt`.
- Tests and CI perform no live WFS / OpenData network.
- Two consecutive `--force` runs without source change still produce an empty diff under `data/`.
- `assign_quartier(lat, lon, geojson)` remains the only point-in-polygon implementation; `transform/dedup.py` does not call it.
- Do not merge Organisationen or across entity types.
- Do not stage `.superpowers/`, `graphify-out/`, generated instance `data/` or `state/`, or unrelated files.
- Do not add LLM review, redirect stubs, or geo-only matches.

---

## File Map

### New files

- `core/src/chreisplus/transform/dedup.py` — name, place, time, clustering, `merge_documents`
- `core/src/chreisplus/store/dedup.py` — members/clusters I/O, `apply_dedup` publish
- `core/tests/transform/test_dedup.py` — matching and merge unit tests
- `core/tests/store/test_dedup.py` — snapshot, publish, manual, split
- `core/tests/test_dedup_runner.py` — runner hook, empty-diff, beispiel-stadt zeros

### Modified files

- `core/schemas/treffpunkt.json` — optional `quellen`
- `core/schemas/aktivitaet.json` — optional `quellen`
- `core/schemas/ressource.json` — optional `quellen`
- `core/src/chreisplus/report.py` — `build_report(..., dedup=)`
- `core/src/chreisplus/runner.py` — snapshot, skip loser upsert, post-pass
- `core/tests/live/test_zuerich_opendata_live.py` — comment only
- `core/web/src/lib/detail/format.ts` — `provenanceQuelleLinks`
- `core/web/src/pages/de/treffpunkt/[slug].astro` — list provenance
- `core/web/src/pages/de/aktivitaet/[slug].astro` — list provenance
- `core/web/src/pages/de/ressource/[slug].astro` — list provenance
- `core/web/src/lib/export/geojson.ts` — pass `quellen`
- `core/web/test/detail.test.ts` — provenance helper
- `core/web/test/export.test.ts` — GeoJSON `quellen`

---

### Task 1: Lenient name matching

**Files:**
- Create: `core/src/chreisplus/transform/dedup.py`
- Test: `core/tests/transform/test_dedup.py`

**Interfaces:**
- Produces: `NAME_JACCARD_MIN: float`, `name_tokens(titel_de: str) -> frozenset[str]`, `names_match(a: str, b: str) -> bool`

- [ ] **Step 1: Write the failing tests**

Create `core/tests/transform/test_dedup.py`:

```python
from chreisplus.transform.dedup import name_tokens, names_match


def test_helen_keller_hyphen_vs_spaces_match():
    a = "Spielplatz Helen-Keller-Strasse"
    b = "Spielplatz Helen Keller Strasse"
    assert name_tokens(a) == frozenset({"helen", "keller", "str"})
    assert names_match(a, b) is True


def test_bare_spielplatz_does_not_match():
    assert name_tokens("Spielplatz") == frozenset()
    assert names_match("Spielplatz", "Spielplatz") is False


def test_umlaut_and_strasse_fold():
    assert names_match("Park am Irchel", "Park am Irchel") is True
    assert name_tokens("Quartiertreff Wipkingen") == frozenset({"wipkingen"})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: FAIL with `ModuleNotFoundError` or `ImportError` for `chreisplus.transform.dedup`.

- [ ] **Step 3: Write minimal implementation**

Create `core/src/chreisplus/transform/dedup.py`:

```python
from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

NAME_JACCARD_MIN = 0.8
MATCH_RADIUS_M = 75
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
    lowered = stripped.lower().replace("ß", "ss")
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
```

Leave the extra imports; later tasks in this file need them. If ruff flags unused imports before those tasks, keep this file compiling by only importing what Task 1 uses and add the rest in later tasks.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/dedup.py core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Add lenient title token matching for cross-source dedup.

EOF
)"
```

---

### Task 2: Place matching

**Files:**
- Modify: `core/src/chreisplus/transform/dedup.py`
- Test: `core/tests/transform/test_dedup.py`

**Interfaces:**
- Consumes: `names_match`
- Produces: `MATCH_RADIUS_M`, `haversine_m(lat1, lon1, lat2, lon2) -> float`, `grid_cell(lat, lon) -> tuple[int, int]`, `neighbour_cells(cell) -> set[tuple[int, int]]`, `place_coords(doc, treffpunkte_by_id=None) -> tuple[float, float] | None`, `places_match(a, b, *, treffpunkte_by_id=None) -> bool`

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/transform/test_dedup.py`:

```python
from chreisplus.transform.dedup import MATCH_RADIUS_M, haversine_m, places_match


def test_haversine_forty_metres_is_within_radius():
    assert haversine_m(47.38, 8.54, 47.38, 8.5405) < MATCH_RADIUS_M


def test_haversine_five_hundred_metres_is_outside_radius():
    assert haversine_m(47.38, 8.54, 47.38, 8.547) > MATCH_RADIUS_M


def test_places_match_treffpunkt_coords():
    a = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.54}
    near = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.5405}
    far = {"entitaet": "treffpunkt", "lat": 47.38, "lon": 8.547}
    assert places_match(a, near) is True
    assert places_match(a, far) is False


def test_places_match_ressource_same_treffpunkt_id():
    a = {"entitaet": "ressource", "treffpunkt_id": "tp_a", "lat": None, "lon": None}
    b = {"entitaet": "ressource", "treffpunkt_id": "tp_a", "lat": None, "lon": None}
    c = {"entitaet": "ressource", "treffpunkt_id": "tp_b", "lat": None, "lon": None}
    assert places_match(a, b) is True
    assert places_match(a, c) is False
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py::test_haversine_forty_metres_is_within_radius -v`

Expected: FAIL with `ImportError` for `haversine_m`.

- [ ] **Step 3: Implement place helpers**

Append to `core/src/chreisplus/transform/dedup.py`:

```python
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
    if isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
        if math.isfinite(lat) and math.isfinite(lon):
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/dedup.py core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Add 75 m place matching for entity dedup.

EOF
)"
```

---

### Task 3: Aktivität time matching

**Files:**
- Modify: `core/src/chreisplus/transform/dedup.py`
- Test: `core/tests/transform/test_dedup.py`

**Interfaces:**
- Produces: `times_match(a: dict, b: dict) -> bool`

- [ ] **Step 1: Write the failing tests**

```python
from chreisplus.transform.dedup import times_match


def test_times_match_same_rrule():
    a = {"wiederholung": "FREQ=WEEKLY;BYDAY=WE", "start": "2026-08-12T18:00:00+02:00"}
    b = {"wiederholung": "BYDAY=WE;FREQ=WEEKLY", "start": "2026-08-19T18:00:00+02:00"}
    assert times_match(a, b) is True


def test_times_match_different_weekdays_do_not():
    a = {"start": "2026-08-11T18:00:00+02:00"}  # Tuesday
    b = {"start": "2026-08-13T18:00:00+02:00"}  # Thursday
    assert times_match(a, b) is False


def test_times_match_overlapping_intervals():
    a = {
        "start": "2026-08-12T18:00:00+02:00",
        "ende": "2026-08-12T20:00:00+02:00",
    }
    b = {
        "start": "2026-08-12T19:00:00+02:00",
        "ende": "2026-08-12T21:00:00+02:00",
    }
    assert times_match(a, b) is True
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py::test_times_match_same_rrule -v`

Expected: FAIL (`times_match` missing).

- [ ] **Step 3: Implement `times_match`**

```python
from zoneinfo import ZoneInfo

ZURICH = ZoneInfo("Europe/Zurich")
MIXED_TIME_TOLERANCE_S = 30 * 60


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
        return _mixed_dated_rrule(sb, ra, _parse_dt(a.get("start")))
    if rb and sa:
        return _mixed_dated_rrule(sa, rb, _parse_dt(b.get("start")))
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
    dated: datetime, parsed: dict[str, str], rrule_start: datetime | None
) -> bool:
    byday = _byday_set(parsed)
    if not byday:
        return False
    if _WEEKDAY_TO_BYDAY[dated.weekday()] not in byday:
        return False
    if rrule_start is None:
        return True
    delta = abs(
        (dated.hour * 3600 + dated.minute * 60 + dated.second)
        - (rrule_start.hour * 3600 + rrule_start.minute * 60 + rrule_start.second)
    )
    return delta <= MIXED_TIME_TOLERANCE_S
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/dedup.py core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Add Aktivität time overlap rules for dedup.

EOF
)"
```

---

### Task 4: Pair match, clusters, survivor

**Files:**
- Modify: `core/src/chreisplus/transform/dedup.py`
- Test: `core/tests/transform/test_dedup.py`

**Interfaces:**
- Produces: `Cluster(entitaet, survivor_external_id, members, status)`, `titel_de(doc) -> str`, `pair_matches(a, b, *, treffpunkte_by_id=None) -> bool`, `choose_survivor(docs) -> dict`, `cluster_documents(docs, *, treffpunkte_by_id=None) -> list[Cluster]`, `remap_treffpunkt_ids(docs, clusters) -> None` (mutates snapshots in place)

`Cluster.status` is `"merged"` when no member has `manuell_bearbeitet: true`, else `"suppressed_manual"`. Size-1 groups are not returned.

- [ ] **Step 1: Write the failing tests**

```python
from chreisplus.transform.dedup import cluster_documents, pair_matches


def _tp(eid: str, titel: str, lat: float, lon: float, **over: object) -> dict:
    doc = {
        "id": f"tp_{eid.replace(':', '_')}",
        "external_id": eid,
        "entitaet": "treffpunkt",
        "titel": {"de": titel},
        "lat": lat,
        "lon": lon,
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
    }
    doc.update(over)
    return doc


def test_pair_matches_helen_near_not_far():
    a = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    near = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    far = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.547)
    assert pair_matches(a, near) is True
    assert pair_matches(a, far) is False


def test_cluster_documents_merges_two_and_skips_organisation():
    a = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    b = _tp(
        "src-b:9",
        "Spielplatz Helen Keller Strasse",
        47.38,
        8.5405,
        first_seen="2026-02-01T00:00:00+01:00",
        id="tp_later",
    )
    org = {
        "id": "og_x",
        "external_id": "src-a:src-a",
        "entitaet": "organisation",
        "titel": {"de": "Org"},
        "first_seen": "2026-01-01T00:00:00+01:00",
        "manuell_bearbeitet": False,
    }
    clusters = cluster_documents([a, b, org])
    assert len(clusters) == 1
    assert clusters[0].survivor_external_id == "src-a:1"
    assert clusters[0].members == ("src-a:1", "src-b:9")
    assert clusters[0].status == "merged"


def test_cluster_suppressed_manual():
    auto = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    manual = _tp(
        "src-b:9",
        "Spielplatz Helen Keller Strasse",
        47.38,
        8.5405,
        manuell_bearbeitet=True,
    )
    clusters = cluster_documents([auto, manual])
    assert clusters[0].status == "suppressed_manual"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py::test_pair_matches_helen_near_not_far -v`

Expected: FAIL (`pair_matches` missing).

- [ ] **Step 3: Implement clustering**

```python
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
    return sorted(docs, key=lambda d: (_parse_first_seen(d), str(d.get("id", ""))))[0]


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
        for doc in group:
            coords = place_coords(doc, treffpunkte_by_id)
            if coords is None and ent == "ressource":
                no_geo.append(doc)
                continue
            if coords is None:
                continue
            buckets.setdefault(grid_cell(coords[0], coords[1]), []).append(doc)
        uf = _UnionFind(
            [str(d["external_id"]) for d in group if isinstance(d.get("external_id"), str)]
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
        str(d["external_id"]): d
        for d in docs
        if isinstance(d.get("external_id"), str)
    }
    for cluster in clusters:
        if cluster.entitaet != "treffpunkt":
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/dedup.py core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Cluster matching same-type entities with a stable survivor.

EOF
)"
```

---

### Task 5: Field-wise `merge_documents`

**Files:**
- Modify: `core/src/chreisplus/transform/dedup.py`
- Test: `core/tests/transform/test_dedup.py`

**Interfaces:**
- Produces: `merge_documents(survivor: dict, others: list[dict]) -> dict`, `provenance(members: list[dict]) -> list[dict]`

`merge_documents` copies identity from `survivor`, unions fields per spec §6.1, sets `quellen` via `provenance([survivor, *others])` sorted by `external_id`, sets `manuell_bearbeitet` to `False`, and sets `lizenz` to the most restrictive member license.

- [ ] **Step 1: Write the failing tests**

```python
from chreisplus.transform.dedup import merge_documents


def test_merge_unions_merkmale_and_keeps_one_beschreibung():
    survivor = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    survivor.update(
        {
            "source": "src-a",
            "source_url": "https://a.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Same text"},
            "kategorien": ["spielen"],
            "merkmale": [
                {
                    "gruppe": "ausstattung",
                    "bezeichnung": {"de": "Boden"},
                    "werte": ["sand"],
                }
            ],
        }
    )
    other = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    other.update(
        {
            "source": "src-b",
            "source_url": "https://b.example/ds",
            "lizenz": "cc-by",
            "beschreibung": {"de": "Same text"},
            "kategorien": ["treffen"],
            "merkmale": [
                {
                    "gruppe": "ausstattung",
                    "bezeichnung": {"de": "Boden"},
                    "werte": ["sand", "holz"],
                }
            ],
        }
    )
    merged = merge_documents(survivor, [other])
    assert merged["external_id"] == "src-a:1"
    assert merged["lizenz"] == "cc-by"
    assert merged["beschreibung"] == {"de": "Same text"}
    assert merged["kategorien"] == ["spielen", "treffen"]
    assert merged["merkmale"][0]["werte"] == ["holz", "sand"]
    assert [q["external_id"] for q in merged["quellen"]] == ["src-a:1", "src-b:9"]


def test_merge_concatenates_distinct_beschreibung():
    survivor = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    survivor.update(
        {
            "source": "src-a",
            "source_url": "https://a.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Alpha"},
        }
    )
    other = _tp("src-b:9", "Spielplatz Helen Keller Strasse", 47.38, 8.5405)
    other.update(
        {
            "source": "src-b",
            "source_url": "https://b.example/ds",
            "lizenz": "cc0",
            "beschreibung": {"de": "Beta"},
        }
    )
    merged = merge_documents(survivor, [other])
    assert merged["beschreibung"]["de"] == "Alpha\n\nBeta"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py::test_merge_unions_merkmale_and_keeps_one_beschreibung -v`

Expected: FAIL (`merge_documents` missing).

- [ ] **Step 3: Implement merge**

Implement `merge_documents` in `core/src/chreisplus/transform/dedup.py` exactly to spec §6.1–§6.2. Required pieces:

```python
LICENSE_RANK = {
    "cc0": 1,
    "cc-by": 2,
    "cc-by-sa": 3,
    "unklar": 4,
    "proprietaer": 5,
}

IDENTITY_KEYS = ("id", "slug", "source", "source_url", "external_id")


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


def _merge_beschreibung(survivor: dict, others: list[dict]) -> dict | None:
    parts: list[tuple[str, str]] = []
    for doc in [survivor, *sorted(others, key=lambda d: str(d.get("external_id", "")))]:
        value = doc.get("beschreibung")
        if isinstance(value, dict) and isinstance(value.get("de"), str):
            parts.append((str(doc["external_id"]), value["de"]))
    if not parts:
        return survivor.get("beschreibung") if isinstance(survivor.get("beschreibung"), dict) else None
    texts = [text for _, text in parts]
    folded = [_fold_ws(text) for text in texts]
    if all(item == folded[0] for item in folded):
        return {"de": texts[0]}
    longest = max(texts, key=lambda t: (len(_fold_ws(t)), t == texts[0]))
    if all(_fold_ws(longest).find(_fold_ws(t)) >= 0 for t in texts):
        return {"de": longest}
    unique: list[str] = []
    seen: set[str] = set()
    for text in texts:
        key = _fold_ws(text)
        if key in seen:
            continue
        seen.add(key)
        unique.append(text)
    return {"de": "\n\n".join(unique)}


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
            if not isinstance(gruppe, str) or not isinstance(label, str) or not isinstance(werte, list):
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


def merge_documents(survivor: dict, others: list[dict]) -> dict:
    members = [survivor, *others]
    merged = dict(survivor)
    for key in IDENTITY_KEYS:
        merged[key] = survivor[key]
    merged["first_seen"] = min(members, key=_parse_first_seen)["first_seen"]
    merged["manuell_bearbeitet"] = False
    merged["lizenz"] = _stricter_license(
        [str(m.get("lizenz", "unklar")) for m in members]
    )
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
    merkmale = _merge_merkmale(members)
    if merkmale is not None:
        merged["merkmale"] = merkmale
    phones: list[str] = []
    kontakt = dict(survivor.get("kontakt") or {}) if isinstance(survivor.get("kontakt"), dict) else {}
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
    return merged
```

Also union `bilder` uniquely by `bild_url` or `bild_quelle_url` (survivor order then others) and `oeffnungszeiten` grouped by `bezeichnung.de` with per-weekday prefer-non-null-then-survivor, as in spec §6.1. Keep those helpers in the same file.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/transform/dedup.py core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Union clustered entity fields and record quellen provenance.

EOF
)"
```

---

### Task 6: Schema `quellen`

**Files:**
- Modify: `core/schemas/treffpunkt.json`
- Modify: `core/schemas/aktivitaet.json`
- Modify: `core/schemas/ressource.json`

**Interfaces:**
- Produces: optional `quellen` array, `minItems` 2, items require `source`, `source_url`, `external_id`, `lizenz`, `additionalProperties: false`

- [ ] **Step 1: Add the property to all three schemas**

Insert this key under `properties` (not in `required`) of each file:

```json
"quellen": {
  "type": "array",
  "minItems": 2,
  "items": {
    "type": "object",
    "additionalProperties": false,
    "required": ["source", "source_url", "external_id", "lizenz"],
    "properties": {
      "source": {"type": "string"},
      "source_url": {"type": "string"},
      "external_id": {"type": "string"},
      "lizenz": {"type": "string"}
    }
  }
}
```

- [ ] **Step 2: Prove a merged document validates**

Add to `core/tests/transform/test_dedup.py`:

```python
from chreisplus.transform.kategorien import load_kategorien
from chreisplus.transform.validate import validate_entity
from pathlib import Path

CORE = Path(__file__).resolve().parents[2]


def test_merged_treffpunkt_validates_against_schema(tmp_path):
    survivor = _tp("src-a:1", "Spielplatz Helen-Keller-Strasse", 47.38, 8.54)
    survivor.update(
        {
            "slug": "helen",
            "source": "src-a",
            "source_url": "https://a.example/ds",
            "lizenz": "cc0",
            "adresse": None,
            "kategorien": ["spielen"],
            "ausserhalb_perimeter": True,
        }
    )
    other = dict(survivor)
    other.update({"external_id": "src-b:9", "source": "src-b", "id": "tp_other"})
    merged = merge_documents(survivor, [other])
    errors = validate_entity(merged, "treffpunkt", {"spielen", "treffen", "essen", "machen", "lernen"})
    assert errors == []
```

If `beispiel-stadt` kategorien differ, pass the set used in `core/tests/store/test_canonical.py` (`{"meet"}` is too small — use the Zürich keys listed above; schema only checks `uniqueItems` plus pipeline’s allowed set).

- [ ] **Step 3: Run the new test**

Run: `uv run --project core pytest core/tests/transform/test_dedup.py::test_merged_treffpunkt_validates_against_schema -v`

Expected: PASS. If it fails because required fields are missing from `_tp`, add `slug`, `adresse`, `kategorien`, `ausserhalb_perimeter` on the survivor in this test only.

- [ ] **Step 4: Commit**

```bash
git add core/schemas/treffpunkt.json core/schemas/aktivitaet.json core/schemas/ressource.json core/tests/transform/test_dedup.py
git commit -m "$(cat <<'EOF'
Allow clustered quellen provenance on entity schemas.

EOF
)"
```

---

### Task 7: Snapshot and cluster-map store

**Files:**
- Create: `core/src/chreisplus/store/dedup.py`
- Test: `core/tests/store/test_dedup.py`

**Interfaces:**
- Produces: `MEMBERS_PATH = Path("state") / "dedup-members.json"`, `CLUSTERS_PATH = Path("state") / "dedup-clusters.json"`, `load_members(instance_dir: Path) -> dict[str, dict]`, `write_members(instance_dir: Path, data: dict[str, dict]) -> None`, `load_cluster_rows(instance_dir: Path) -> list[dict]`, `write_cluster_rows(instance_dir: Path, rows: list[dict]) -> None`, `non_survivor_ids(rows: list[dict]) -> set[str]`, `put_member(members, doc) -> None` (freeze `id`/`slug`/`first_seen` if that key already exists)

- [ ] **Step 1: Write the failing tests**

Create `core/tests/store/test_dedup.py`:

```python
from pathlib import Path

from chreisplus.store.dedup import (
    load_cluster_rows,
    load_members,
    non_survivor_ids,
    put_member,
    write_cluster_rows,
    write_members,
)
from chreisplus.store.serialize import dumps


def test_members_roundtrip_and_freeze(tmp_path: Path):
    first = {
        "id": "tp_a",
        "external_id": "src-a:1",
        "slug": "a",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "titel": {"de": "A"},
    }
    members: dict[str, dict] = {}
    put_member(members, first)
    later = dict(first)
    later["id"] = "tp_changed"
    later["slug"] = "changed"
    later["first_seen"] = "2026-02-01T00:00:00+01:00"
    later["titel"] = {"de": "A2"}
    put_member(members, later)
    write_members(tmp_path, members)
    loaded = load_members(tmp_path)
    assert loaded["src-a:1"]["id"] == "tp_a"
    assert loaded["src-a:1"]["first_seen"] == "2026-01-01T00:00:00+01:00"
    assert loaded["src-a:1"]["titel"] == {"de": "A2"}
    text = (tmp_path / "state" / "dedup-members.json").read_text(encoding="utf-8")
    assert text == dumps(loaded)


def test_cluster_rows_roundtrip(tmp_path: Path):
    rows = [
        {
            "id": "tp_a",
            "entitaet": "treffpunkt",
            "survivor_external_id": "src-a:1",
            "members": ["src-a:1", "src-b:9"],
            "status": "merged",
        }
    ]
    assert non_survivor_ids(rows) == {"src-b:9"}
    write_cluster_rows(tmp_path, rows)
    loaded = load_cluster_rows(tmp_path)
    assert loaded == rows
    text = (tmp_path / "state" / "dedup-clusters.json").read_text(encoding="utf-8")
    assert text == dumps({"clusters": rows})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/store/test_dedup.py -v`

Expected: FAIL (`store.dedup` missing).

- [ ] **Step 3: Implement store I/O**

Create `core/src/chreisplus/store/dedup.py`:

```python
from __future__ import annotations

import json
from pathlib import Path

from chreisplus.store.serialize import dumps, write_json
from chreisplus.transform.dedup import Cluster

MEMBERS_PATH = Path("state") / "dedup-members.json"
CLUSTERS_PATH = Path("state") / "dedup-clusters.json"


def load_members(instance_dir: Path) -> dict[str, dict]:
    path = instance_dir / MEMBERS_PATH
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return {}
    return {str(k): v for k, v in data.items() if isinstance(v, dict)}


def write_members(instance_dir: Path, data: dict[str, dict]) -> None:
    write_json(instance_dir / MEMBERS_PATH, dict(sorted(data.items())))


def put_member(members: dict[str, dict], doc: dict) -> None:
    key = doc["external_id"]
    existing = members.get(key)
    to_store = dict(doc)
    if existing is not None:
        to_store["id"] = existing["id"]
        to_store["slug"] = existing["slug"]
        to_store["first_seen"] = existing["first_seen"]
    members[key] = to_store


def drop_source_members(members: dict[str, dict], source_id: str, observed: set[str]) -> None:
    for key in list(members):
        doc = members[key]
        if doc.get("source") == source_id and key not in observed:
            del members[key]


def cluster_to_row(cluster: Cluster, survivor_id: str) -> dict:
    return {
        "id": survivor_id,
        "entitaet": cluster.entitaet,
        "survivor_external_id": cluster.survivor_external_id,
        "members": list(cluster.members),
        "status": cluster.status,
    }


def load_cluster_rows(instance_dir: Path) -> list[dict]:
    path = instance_dir / CLUSTERS_PATH
    if not path.is_file():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    clusters = data.get("clusters") if isinstance(data, dict) else None
    if not isinstance(clusters, list):
        return []
    return [row for row in clusters if isinstance(row, dict)]


def write_cluster_rows(instance_dir: Path, rows: list[dict]) -> None:
    ordered = sorted(rows, key=lambda row: str(row.get("id", "")))
    write_json(instance_dir / CLUSTERS_PATH, {"clusters": ordered})


def non_survivor_ids(rows: list[dict]) -> set[str]:
    out: set[str] = set()
    for row in rows:
        survivor = row.get("survivor_external_id")
        members = row.get("members")
        if not isinstance(survivor, str) or not isinstance(members, list):
            continue
        for member in members:
            if isinstance(member, str) and member != survivor:
                out.add(member)
    return out
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/store/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/store/dedup.py core/tests/store/test_dedup.py
git commit -m "$(cat <<'EOF'
Persist unmerged dedup snapshots and cluster membership.

EOF
)"
```

---

### Task 8: Publish pass (`apply_dedup`)

**Files:**
- Modify: `core/src/chreisplus/store/dedup.py`
- Modify: `core/tests/store/test_dedup.py`

**Interfaces:**
- Consumes: `cluster_documents`, `merge_documents`, `remap_treffpunkt_ids`, `choose_survivor` (via cluster survivor key), `assign_quartier`, `validate_entity`, `entity_path`, `dumps`
- Produces: `apply_dedup(instance_dir: Path, members: dict[str, dict], *, dry_run: bool, last_seen: dict[str, str], allowed_kategorien: set[str]) -> tuple[dict, list[dict]]`

Return value: `({"clusters": int, "merged_members": int, "suppressed_manual": int}, alerts)`.

Behaviour:

1. Cluster Treffpunkte from `members`.
2. `remap_treffpunkt_ids` on all member docs.
3. Cluster Aktivitäten, then Ressourcen (pass treffpunkte_by_id keyed by entity `id`).
4. For each `merged` cluster: `merge_documents`, `assign_quartier` from instance `geo/quartiere.geojson`, `validate_entity`. On errors: alert `kind: dedup_merge_invalid`, `severity: alert`, leave files as they were, skip that cluster.
5. Write survivor via `write_json(entity_path(...))`. Unlink loser paths if present. Do not count those unlinks as source `removed`.
6. For `suppressed_manual`: do not write manual files; unlink automatic member paths if present; alert `kind: dedup_suppressed_manual`, `severity: warn`, with `external_id` of auto and manual.
7. Size-1 entities: ensure snapshot is published at `entity_path` (needed when a former loser splits out).
8. `write_cluster_rows` unless `dry_run`.
9. For each merged cluster, set `last_seen[survivor_external_id]` to the max of member `last_seen` values that exist in the dict.
10. `dry_run=True`: compute the report, write nothing.

Use a tiny `geo/quartiere.geojson` copied from `core/beispiel-stadt/geo/quartiere.geojson` in tests.

- [ ] **Step 1: Write failing publish tests**

Append to `core/tests/store/test_dedup.py`:

```python
import json
import shutil

from chreisplus.store.dedup import apply_dedup
from chreisplus.store.paths import entity_path
from chreisplus.store.serialize import dumps

CORE = Path(__file__).resolve().parents[2]
QUARTIERE = CORE / "beispiel-stadt" / "geo" / "quartiere.geojson"
ALLOWED = {"meet"}


def _instance(tmp_path: Path) -> Path:
    inst = tmp_path / "inst"
    (inst / "geo").mkdir(parents=True)
    shutil.copy(QUARTIERE, inst / "geo" / "quartiere.geojson")
    return inst


def _tp(
    *,
    source: str,
    ext: str,
    entity_id: str,
    titel: str,
    lat: float,
    lon: float,
    first_seen: str,
    beschreibung: str | None = None,
    manuell: bool = False,
    last_seen: str = "2026-09-01T00:00:00+02:00",
) -> dict:
    doc = {
        "id": entity_id,
        "external_id": f"{source}:{ext}",
        "slug": entity_id.removeprefix("tp_"),
        "source": source,
        "source_url": f"https://{source}.example/ds",
        "first_seen": first_seen,
        "last_seen": last_seen,
        "manuell_bearbeitet": manuell,
        "lizenz": "cc0",
        "titel": {"de": titel},
        "adresse": "Helen-Keller-Strasse 1",
        "lat": lat,
        "lon": lon,
        "kategorien": ["meet"],
        "ausserhalb_perimeter": False,
    }
    if beschreibung is not None:
        doc["beschreibung"] = {"de": beschreibung}
    return doc


def _ak(*, source: str, ext: str, entity_id: str, treffpunkt_id: str) -> dict:
    return {
        "id": entity_id,
        "external_id": f"{source}:{ext}",
        "slug": entity_id.removeprefix("ak_"),
        "source": source,
        "source_url": f"https://{source}.example/event",
        "first_seen": "2026-01-01T00:00:00+01:00",
        "last_seen": "2026-09-01T00:00:00+02:00",
        "manuell_bearbeitet": False,
        "lizenz": "cc0",
        "titel": {"de": "Offenes Spielen"},
        "kategorien": ["meet"],
        "start": "2026-09-18T15:00:00+02:00",
        "ende": "2026-09-18T16:00:00+02:00",
        "treffpunkt_id": treffpunkt_id,
    }


NEAR_A = _tp(
    source="src-a",
    ext="1",
    entity_id="tp_a",
    titel="Spielplatz Helen-Keller-Strasse",
    lat=47.3800,
    lon=8.5400,
    first_seen="2026-01-01T00:00:00+01:00",
    beschreibung="Schaukel",
)
NEAR_B = _tp(
    source="src-b",
    ext="9",
    entity_id="tp_b",
    titel="Spielplatz Helen Keller Strasse",
    lat=47.3803,
    lon=8.5400,
    first_seen="2026-02-01T00:00:00+01:00",
    beschreibung="Rutsche",
)
FAR_B = dict(NEAR_B)
FAR_B["lat"] = 47.3845


def test_nearby_pair_publishes_one_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, NEAR_B["external_id"]: NEAR_B}
    last_seen: dict[str, str] = {}
    report, alerts = apply_dedup(
        inst, members, dry_run=False, last_seen=last_seen, allowed_kategorien=ALLOWED
    )
    assert alerts == []
    assert report == {"clusters": 1, "merged_members": 2, "suppressed_manual": 0}
    survivor = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    loser = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    assert survivor.is_file()
    assert not loser.exists()
    data = json.loads(survivor.read_text(encoding="utf-8"))
    assert len(data["quellen"]) == 2
    assert "Schaukel" in data["beschreibung"]["de"]
    assert "Rutsche" in data["beschreibung"]["de"]
    assert last_seen["src-a:1"] == "2026-09-01T00:00:00+02:00"


def test_far_pair_keeps_two_files(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, FAR_B["external_id"]: FAR_B}
    report, _ = apply_dedup(
        inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED
    )
    assert report["clusters"] == 0
    a = json.loads(entity_path(inst, "treffpunkt", "src-a", "tp_a").read_text(encoding="utf-8"))
    b = json.loads(entity_path(inst, "treffpunkt", "src-b", "tp_b").read_text(encoding="utf-8"))
    assert "quellen" not in a
    assert "quellen" not in b


def test_manual_suppresses_auto_and_leaves_manual_bytes(tmp_path: Path):
    inst = _instance(tmp_path)
    manual = dict(NEAR_A)
    manual["manuell_bearbeitet"] = True
    auto_path = entity_path(inst, "treffpunkt", "src-b", "tp_b")
    auto_path.parent.mkdir(parents=True, exist_ok=True)
    auto_path.write_text(dumps(NEAR_B), encoding="utf-8")
    manual_path = entity_path(inst, "treffpunkt", "src-a", "tp_a")
    manual_path.parent.mkdir(parents=True, exist_ok=True)
    manual_path.write_text(dumps(manual), encoding="utf-8")
    before = manual_path.read_bytes()
    members = {manual["external_id"]: manual, NEAR_B["external_id"]: NEAR_B}
    report, alerts = apply_dedup(
        inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED
    )
    assert report["suppressed_manual"] == 1
    assert report["clusters"] == 0
    assert any(a.get("kind") == "dedup_suppressed_manual" for a in alerts)
    assert manual_path.read_bytes() == before
    assert not auto_path.exists()


def test_split_does_not_leave_loser_prose_on_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: dict(NEAR_A), NEAR_B["external_id"]: dict(NEAR_B)}
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    members[FAR_B["external_id"]] = FAR_B
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    survivor = json.loads(
        entity_path(inst, "treffpunkt", "src-a", "tp_a").read_text(encoding="utf-8")
    )
    loser = json.loads(
        entity_path(inst, "treffpunkt", "src-b", "tp_b").read_text(encoding="utf-8")
    )
    assert "quellen" not in survivor
    assert "Rutsche" not in survivor.get("beschreibung", {}).get("de", "")
    assert loser["beschreibung"]["de"] == "Rutsche"


def test_aktivitaet_treffpunkt_id_remaps_to_survivor(tmp_path: Path):
    inst = _instance(tmp_path)
    activity = _ak(source="src-a", ext="evt", entity_id="ak_evt", treffpunkt_id="tp_b")
    members = {
        NEAR_A["external_id"]: NEAR_A,
        NEAR_B["external_id"]: NEAR_B,
        activity["external_id"]: activity,
    }
    apply_dedup(inst, members, dry_run=False, last_seen={}, allowed_kategorien=ALLOWED)
    published = json.loads(
        entity_path(inst, "aktivitaet", "src-a", "ak_evt").read_text(encoding="utf-8")
    )
    assert published["treffpunkt_id"] == "tp_a"


def test_dry_run_writes_nothing(tmp_path: Path):
    inst = _instance(tmp_path)
    members = {NEAR_A["external_id"]: NEAR_A, NEAR_B["external_id"]: NEAR_B}
    apply_dedup(inst, members, dry_run=True, last_seen={}, allowed_kategorien=ALLOWED)
    assert not (inst / "data").exists()
    assert not (inst / "state" / "dedup-clusters.json").exists()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/store/test_dedup.py -v`

Expected: FAIL (`apply_dedup` missing).

- [ ] **Step 3: Implement `apply_dedup`**

Implement in `store/dedup.py`. Keep it as the only function that writes/deletes canonical entity files for clustering. Import `assign_quartier` from `chreisplus.geo.quartier` and `validate_entity` from `chreisplus.transform.validate`. On `dry_run`, return counts without `write_json` / `unlink`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/store/test_dedup.py core/tests/transform/test_dedup.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/store/dedup.py core/tests/store/test_dedup.py
git commit -m "$(cat <<'EOF'
Publish one survivor file per matching entity cluster.

EOF
)"
```

---

### Task 9: Runner hook and report

**Files:**
- Modify: `core/src/chreisplus/report.py` — `build_report(sources, duration, dedup=None)`
- Modify: `core/src/chreisplus/runner.py` — snapshot, skip loser upsert, post-pass
- Test: `core/tests/test_dedup_runner.py`
- Modify: `core/tests/live/test_zuerich_opendata_live.py` — module docstring only

**Interfaces:**
- Consumes: `put_member`, `drop_source_members`, `load_members`, `write_members`, `load_cluster_rows`, `non_survivor_ids`, `apply_dedup`
- Produces: `report["dedup"] = {clusters, merged_members, suppressed_manual}` always present (zeros if skipped)

Runner changes:

1. At start of `run()`, `members = load_members(instance_dir)` and `losers = non_survivor_ids(load_cluster_rows(instance_dir))`.
2. In `_import_batch`, after a successful `transform_record`, `put_member(members, document)`. If `document["external_id"] in losers` and the cluster status from disk is `merged` (not `suppressed_manual` with this key as an auto): skip `_upsert`, append to `last_seen_keys`, count as `unchanged` (do not increment `new`).
3. After a source fetch that is `ok` with non-empty `observed` and not `suppress_deletes`: `drop_source_members(members, source.id, observed)`.
4. After the source loop in `run()`, if not `dry_run`: `write_members`; `dedup_report, dedup_alerts = apply_dedup(...)`; extend `report["alerts"]`. If `dry_run`: still call `apply_dedup(..., dry_run=True)` so the printed report includes `dedup`, but pass a copy of members.
5. `build_report(..., dedup=dedup_report)` with default zeros.
6. `beispiel-stadt --force` → `dedup.clusters == 0`.
7. Two overlapping fixture sources in a tmp instance, second `--force` → `data/` file bytes identical; no loser file.
8. Replace the live-test comment “cross-source deduplication is out of scope (product decision)” with: overlapping POIs may be merged by the pipeline when they match the dedup rules; this live test does not assert merge counts.

Skip loser upsert only when the previous cluster map still lists that key. The post-pass always recomputes from snapshots, so a split republishes the former loser even if it was skipped this run — **unless** it was skipped and never snapshotted. Therefore: **always `put_member`**, and skip `_upsert` only. The post-pass writes the correct published set.

- [ ] **Step 1: Write failing runner tests**

Create `core/fixtures/dedup/park-a.json`:

```json
[
  {
    "id": "hk-1",
    "title": "Spielplatz Helen-Keller-Strasse",
    "address": "Helen-Keller-Strasse 1",
    "lat": 47.38,
    "lon": 8.54,
    "url": "https://a.example/hk"
  }
]
```

Create `core/fixtures/dedup/park-b.json`:

```json
[
  {
    "id": "hk-9",
    "title": "Spielplatz Helen Keller Strasse",
    "address": "Helen Keller Strasse 1",
    "lat": 47.3803,
    "lon": 8.54,
    "url": "https://b.example/hk"
  }
]
```

Create `core/tests/test_dedup_runner.py`:

```python
import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from chreisplus.runner import run

CORE = Path(__file__).resolve().parents[1]
BEISPIEL = CORE / "beispiel-stadt"
FIXTURES = CORE / "fixtures"
NOW = datetime(2026, 8, 28, 12, 0, tzinfo=timezone(timedelta(hours=2)))
LATER = NOW + timedelta(days=1)

PARK_YML = """\
id: {sid}
name: Park {sid}
organisation:
  name: Test Org
  website: https://example.org
adapter: rest
url: file:dedup/{sid}.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
  adresse: address
  lat: lat
  lon: lon
defaults:
  kategorien:
    - meet
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def copy_instance(tmp_path: Path) -> Path:
    def ignore(directory: str, names: list[str]) -> list[str]:
        parts = Path(directory).parts
        if "data" in parts or "state" in parts:
            return [n for n in names if n.endswith(".json")]
        return []

    return shutil.copytree(BEISPIEL, tmp_path / "inst", ignore=ignore)


def add_park_sources(instance: Path) -> None:
    quellen = instance / "quellen"
    (quellen / "park-a.yml").write_text(PARK_YML.format(sid="park-a"), encoding="utf-8")
    (quellen / "park-b.yml").write_text(PARK_YML.format(sid="park-b"), encoding="utf-8")


def test_beispiel_stadt_reports_zero_clusters(tmp_path: Path):
    instance = copy_instance(tmp_path)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"] == {
        "clusters": 0,
        "merged_members": 0,
        "suppressed_manual": 0,
    }


def test_overlapping_sources_merge_and_second_run_empty_data_diff(tmp_path: Path):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    assert report["dedup"]["merged_members"] == 2
    data = instance / "data"
    park_files = {
        src: list((data / "treffpunkte" / src).glob("*.json"))
        for src in ("park-a", "park-b")
    }
    nonempty = [src for src, files in park_files.items() if files]
    assert len(nonempty) == 1
    assert len(park_files[nonempty[0]]) == 1
    merged = json.loads(park_files[nonempty[0]][0].read_text(encoding="utf-8"))
    assert len(merged["quellen"]) == 2
    before = {p: p.read_bytes() for p in data.rglob("*.json")}
    _, second = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=False, now=LATER
    )
    after = {p: p.read_bytes() for p in data.rglob("*.json")}
    assert before == after
    assert second["dedup"]["clusters"] == 1


def test_dry_run_does_not_write_members_or_clusters(tmp_path: Path):
    instance = copy_instance(tmp_path)
    add_park_sources(instance)
    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )
    assert code == 0
    assert report["dedup"]["clusters"] == 1
    assert not (instance / "state" / "dedup-members.json").exists()
    assert not (instance / "state" / "dedup-clusters.json").exists()
    assert not (instance / "data").exists()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_dedup_runner.py -v`

Expected: FAIL (no `dedup` key and/or duplicates remain).

- [ ] **Step 3: Wire runner and `build_report`**

Change `build_report` to:

```python
def build_report(
    sources: list[dict],
    duration: float,
    dedup: dict | None = None,
) -> dict:
    report = {
        "sources": sources,
        "new": sum(s.get("new", 0) for s in sources),
        "changed": sum(s.get("changed", 0) for s in sources),
        "removed": sum(s.get("removed", 0) for s in sources),
        "errors": [e for s in sources for e in s.get("errors", [])],
        "duration": duration,
        "skipped": sum(1 for s in sources if s.get("status") == "skipped"),
        "alerts": [a for s in sources for a in s.get("alerts", [])],
        "dedup": dedup
        or {"clusters": 0, "merged_members": 0, "suppressed_manual": 0},
    }
    return report
```

Thread `members` through `_run_source` / `_import_batch` (add a `members: dict[str, dict]` argument). After all sources:

```python
    if not dry_run:
        write_members(instance_dir, members)
    last_seen = load_last_seen(instance_dir)
    dedup_report, dedup_alerts = apply_dedup(
        instance_dir,
        members,
        dry_run=dry_run,
        last_seen=last_seen,
        allowed_kategorien=load_kategorien(instance_dir),
    )
    if not dry_run:
        write_last_seen(instance_dir, last_seen)
    report = build_report(
        entries,
        time.perf_counter() - started,
        dedup=dedup_report,
    )
    report["alerts"] = [*report["alerts"], *dedup_alerts]
```

Keep existing `write_last_seen` inside `_run_source` as it is today; the extra max-of-members update lives in `apply_dedup`.

- [ ] **Step 4: Run tests**

Run: `uv run --project core pytest core/tests/test_dedup_runner.py core/tests/test_e2e_beispiel_stadt.py core/tests/store/test_dedup.py core/tests/transform/test_dedup.py -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/report.py core/src/chreisplus/runner.py core/tests/test_dedup_runner.py core/tests/live/test_zuerich_opendata_live.py core/fixtures/dedup
git commit -m "$(cat <<'EOF'
Run cross-source dedup after ingest and report cluster counts.

EOF
)"
```

---

### Task 10: Detail provenance and GeoJSON

**Files:**
- Modify: `core/web/src/lib/detail/format.ts`
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/src/pages/de/aktivitaet/[slug].astro`
- Modify: `core/web/src/pages/de/ressource/[slug].astro`
- Modify: `core/web/src/lib/export/geojson.ts`
- Test: `core/web/test/detail.test.ts`
- Test: `core/web/test/export.test.ts`

**Interfaces:**
- Produces: `provenanceQuelleLinks(entity: { quellen?: unknown; source_url?: unknown }): { href: string; text: string }[]`

Rules: if `quellen` is an array of length ≥ 2, take each `source_url` that is an `http:`/`https:` URL (reject `.ics` path and `file:`). Deduplicate hrefs, keep first. Link text is `quelleLinkText(href)`. If `quellen` is absent, return one link from `source_url` using the same http(s) filter (today’s single Quelle line). Cards stay on `cardModel.quelleHref` (one link). GeoJSON copies `entity.quellen` onto `properties.quellen` when it is a non-empty array; omit otherwise.

- [ ] **Step 1: Write the failing helper test**

In `core/web/test/detail.test.ts`:

```typescript
import { provenanceQuelleLinks, quelleLinkText } from "../src/lib/detail/format";

describe("provenanceQuelleLinks", () => {
  it("lists unique http quellen in array order", () => {
    expect(
      provenanceQuelleLinks({
        quellen: [
          {
            source: "a",
            source_url: "https://a.example/ds",
            external_id: "a:1",
            lizenz: "cc0",
          },
          {
            source: "b",
            source_url: "https://b.example/ds",
            external_id: "b:9",
            lizenz: "cc0",
          },
          {
            source: "a",
            source_url: "https://a.example/ds",
            external_id: "a:1",
            lizenz: "cc0",
          },
        ],
      }),
    ).toEqual([
      { href: "https://a.example/ds", text: "a.example" },
      { href: "https://b.example/ds", text: "b.example" },
    ]);
  });

  it("falls back to a single source_url", () => {
    expect(
      provenanceQuelleLinks({ source_url: "https://example.org/park" }),
    ).toEqual([{ href: "https://example.org/park", text: "example.org" }]);
  });
});
```

In `core/web/test/export.test.ts`, add inside `describe("buildTreffpunkteGeojson")`:

```typescript
  it("copies quellen onto properties when present", () => {
    const quellen = [
      {
        source: "a",
        source_url: "https://a.example/ds",
        external_id: "a:1",
        lizenz: "cc0",
      },
      {
        source: "b",
        source_url: "https://b.example/ds",
        external_id: "b:9",
        lizenz: "cc0",
      },
    ];
    const withQuellen = JSON.parse(
      buildTreffpunkteGeojson([tp({ id: "tp_merged", quellen })]),
    );
    expect(withQuellen.features[0].properties.quellen).toEqual(quellen);
    const without = JSON.parse(buildTreffpunkteGeojson([tp({ id: "tp_park" })]));
    expect(without.features[0].properties).not.toHaveProperty("quellen");
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- test/detail.test.ts test/export.test.ts` from `core/web`

Expected: FAIL (`provenanceQuelleLinks` missing).

- [ ] **Step 3: Implement helper, templates, GeoJSON**

Add to `core/web/src/lib/detail/format.ts`:

```typescript
function isPublicHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const path = parsed.pathname.toLowerCase();
    if (path.endsWith(".ics") || path.includes("ical.php")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function provenanceQuelleLinks(entity: {
  quellen?: unknown;
  source_url?: unknown;
}): { href: string; text: string }[] {
  const rows: string[] = [];
  const quellen = entity.quellen;
  if (Array.isArray(quellen) && quellen.length >= 2) {
    for (const item of quellen) {
      if (
        item !== null &&
        typeof item === "object" &&
        "source_url" in item &&
        typeof item.source_url === "string" &&
        isPublicHttpUrl(item.source_url)
      ) {
        rows.push(item.source_url);
      }
    }
  } else if (typeof entity.source_url === "string" && isPublicHttpUrl(entity.source_url)) {
    rows.push(entity.source_url);
  }
  const seen = new Set<string>();
  const out: { href: string; text: string }[] = [];
  for (const href of rows) {
    if (seen.has(href)) {
      continue;
    }
    seen.add(href);
    out.push({ href, text: quelleLinkText(href) });
  }
  return out;
}
```

In each detail page, replace the single Quelle `<p>` with a loop over `provenanceQuelleLinks(entity)` (one `<p>Quelle: <a …>` per link, or one `<p>` with several `<a>` separated by comma — pick **one `<p>` per href** so existing `Quelle: <a` tests still match the first link). Keep `KorrekturhinweisForm` `sourceUrl` as the first provenance href or `null`.

In `buildTreffpunkteGeojson`, add `...(Array.isArray(e.quellen) && e.quellen.length > 0 ? { quellen: e.quellen } : {})` inside `properties`.

- [ ] **Step 4: Run tests**

Run from `core/web`: `npm test -- test/detail.test.ts test/export.test.ts test/eintrags-karte.test.ts`

Expected: PASS. Cards still have at most one Quelle marker-link.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/detail/format.ts core/web/src/pages/de/treffpunkt/[slug].astro core/web/src/pages/de/aktivitaet/[slug].astro core/web/src/pages/de/ressource/[slug].astro core/web/src/lib/export/geojson.ts core/web/test/detail.test.ts core/web/test/export.test.ts
git commit -m "$(cat <<'EOF'
List clustered source URLs on detail pages and GeoJSON.

EOF
)"
```

---

## Self-review (plan vs spec)

| Spec § | Task |
|--------|------|
| Lenient name + stopwords + Jaccard 0.8 | 1 |
| 75 m haversine, grid neighbours, Ressource `treffpunkt_id` | 2 |
| Aktivität time / RRULE / mixed | 3 |
| Same type only, union-find, survivor, manual status | 4 |
| Field union, `quellen`, license rank | 5 |
| Schema `quellen` | 6 |
| `state/dedup-members.json` / `dedup-clusters.json`, freeze identity | 7 |
| Publish, delete losers, split, remap `treffpunkt_id`, `assign_quartier`, fail closed, `suppressed_manual` | 8 |
| Runner skip loser upsert, `drop_source_members`, report `dedup`, empty-diff, live comment, beispiel-stadt zeros | 9 |
| Detail list, card still one Quelle, GeoJSON `properties.quellen` | 10 |
| Organisation out of scope | 4 (`entitaet == organisation` never clusters) |
| Dry-run writes nothing | 8–9 |

No TBD placeholders. `Cluster`, `apply_dedup`, `provenanceQuelleLinks`, and `build_report(..., dedup=)` names are used consistently across tasks. Tasks 7–9 now include complete pytest bodies (no `tmp_path := Path` stubs).
