# Cross-source entity de-duplication

**Date:** 2026-09-18
**Status:** accepted
**Authoritative product spec:** [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Datenfluss → Datentransformation*, Entscheid *Quellenübergreifend zusammenführen, Upsert bleibt quellenintern*
**Field names and types:** [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)
**Related:** [Duplikate-Check](https://app.notion.com/p/3c66f6354c4d800f92faeaf75299e4e6)

**Amends:**

- `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md` — within-source upsert is unchanged. A post-pass after all due sources may merge **cross-source** records of the same entity type into one published file.
- `docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md` and `docs/superpowers/specs/2026-09-15-opendata-park-jugendtreff-nachbarschaftshilfe-design.md` — overlapping Open-Data POIs are no longer left as duplicate cards once they match this spec’s rules.
- `docs/superpowers/specs/2026-08-29-block2.3-detailseiten-design.md` §3.3 — a clustered entity lists every provenance `source_url`, not only the survivor’s.
- `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md` — GeoJSON still emits **one** feature per published Treffpunkt; clustered features add `properties.quellen` when present. `source` / `source_url` remain the survivor’s.
- `docs/superpowers/specs/2026-09-18-public-quelle-href-design.md` — card / ICS still use one `publicQuelleHref` from the published entity. Detail provenance links are the extra clustered `source_url`s (each must pass `isPublicWebpage`).

Hard rules unchanged: `core/src/chreisplus/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains `core/beispiel-stadt`. Tests and CI perform no live WFS. Two consecutive `--force` runs without source change still produce an empty diff under `data/`.

Where this spec and the technical concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz wins. Thresholds, token lists, and field-union tables live here; the concept states the product rules.

---

## 1. Goal

After a pipeline run, the published canonical dataset contains **at most one file** for the same real-world Treffpunkt, Aktivität, or Ressource when two or more **automatic** sources describe it. Visitors see one card, one map pin, and one detail URL. Content that differs is kept (union); content that is the same is kept once. Two `manuell_bearbeitet` files that match each other stay two published cards (a moderator problem; the pipeline does not write them).

Matching is **lenient on names** (hyphens, punctuation, `Strasse`/`Str.`) and **strict on place**: similar titles in different Quartiere stay separate. Aktivitäten also need overlapping or equivalent time.

Identity for ingest stays `{source.id}:{raw_external_id}`. Cross-source merge is a later, deterministic step — not a change to within-source upsert.

Success is the acceptance tests in §10, run offline in CI.

---

## 2. Non-goals (this slice)

- Merging Organisationen (one file per source id; Quellenverzeichnis already groups by exact name)
- Merging across entity types (a Treffpunkt never merges with an Aktivität)
- Geo-only matches that fail the name rule (e.g. *Irchelpark* vs *Spielplatz Irchel* unless tokens still meet §5.1)
- LLM review queues, moderator confirmations, or a UI for proposed matches
- Redirect stubs for losing slugs (old URLs 404)
- Changing within-source upsert, `manuell_bearbeitet` skip-write, or delete-on-empty-fetch
- Fuzzy matching of crawl follow-pages, GZ map markers, or Quellenverzeichnis organisation names
- Committing generated `instance-zuerich/data/` or `state/`

---

## 3. Decisions

| Topic | Choice |
|---|---|
| Scope | Treffpunkt, Aktivität, Ressource. Same type only |
| Where | Pipeline. One published survivor per cluster |
| Evidence | Unmerged per-source snapshots in `state/` so merge is recomputed each run |
| Name | Lenient normalize + distinctive-token Jaccard ≥ 0.8 |
| Place | Haversine ≤ 200 m (Ressource: same `treffpunkt_id` after Treffpunkt clustering, else own coordinates) |
| Aktivität time | Interval overlap, same calendar day, equal RRULE, or mixed weekday+time rule |
| Survivor | Earliest `first_seen`, then lexicographic `id`. `id` / `slug` never change |
| Content | Field-wise union, not winner-takes-all |
| Provenance | Optional `quellen[]` on the published file when a cluster has ≥ 2 members |
| Manual files | Never written. Automatic duplicate is not published |
| Generic titles | After stopwords, **at least one token on each side** or it is not a name match |
| Transitive | Union-find: A~B and B~C in one cluster even if A is farther from C than 200 m |
| Organisation | Out of scope |

---

## 4. Architecture

Within-source ingest is unchanged. Dedup is a **store-level post-pass** plus snapshot I/O around upsert.

```
due sources
  → fetch / transform / write unmerged snapshot
  → upsert published file only if this external_id is not a known non-survivor
→ after all due sources:
     drop snapshots whose source succeeded and no longer lists that id
     cluster Treffpunkte from snapshots
     remap treffpunkt_id on Aktivität/Ressource snapshots
     cluster Aktivitäten, then Ressourcen
     publish survivors, delete loser files, write cluster map
→ website / exports read published files only
```

Units:

| File | Responsibility |
|------|----------------|
| `core/src/chreisplus/transform/dedup.py` | Name normalize, Jaccard, haversine, time overlap, union-find clustering, field-wise `merge_documents` |
| `core/src/chreisplus/store/dedup.py` | Load/save `state/dedup-members.json` and `state/dedup-clusters.json`; apply publish/delete of clustered files |
| `core/src/chreisplus/runner.py` | Write snapshot after a successful transform; skip loser upserts; run the post-pass; attach a `dedup` block to the run report |
| `core/schemas/{treffpunkt,aktivitaet,ressource}.json` | Optional `quellen` array |
| Detail templates | List provenance URLs when `quellen` has ≥ 2 entries |
| `core/web/src/lib/export/geojson.ts` | Pass through `quellen` when present |

`transform/dedup.py` is pure: documents in, clusters and merged documents out. It does not read the instance directory and does not call `assign_quartier`. The store module owns paths, serialization, `manuell_bearbeitet` skip-write, and quartier recompute after merge. No Zürich source ids or POI names in `core/`.

### 4.1 Snapshots (`state/dedup-members.json`)

One JSON object, keys = upsert `external_id`, values = the last successfully transformed **unmerged** document (the same payload that within-source upsert would write, including `id` / `slug` / `first_seen` after the existing freeze-on-update rules).

Snapshots are `state/`, gitignored like `last_seen.json`. Merge is always computed from snapshots, never from a previously merged survivor. That is what makes a later split correct: if two POIs stop matching, each snapshot is published again as its own file, without leftover unioned prose on the old survivor.

On a successful source fetch (including a non-empty list that later fails some records):

- Every record that transformed successfully **replaces** its snapshot.
- Snapshots whose `source` equals this source id and whose key is **not** in this run’s observed ids are **deleted** (same deletion gate as `delete_missing`: not on adapter error, not on zero records).

`first_seen` / `id` / `slug` on a snapshot follow the published-file freeze if that `external_id` already exists on disk **or** in the snapshot map.

### 4.2 Cluster map (`state/dedup-clusters.json`)

```json
{
  "clusters": [
    {
      "id": "tp_spielplatz-helen-keller-a1b2c3d4",
      "entitaet": "treffpunkt",
      "survivor_external_id": "src-a:poi-1",
      "members": ["src-a:poi-1", "src-b:poi-9"],
      "status": "merged"
    }
  ]
}
```

- `id` is the survivor entity `id` (stable).
- `members` is sorted lexicographically and always includes the survivor key.
- `status` is `merged` or `suppressed_manual`.
- Clusters of size 1 are **not** stored.
- Serialization: sorted keys, two-space indent, UTF-8, trailing newline (same as entity files).

The runner consults this map **before** upsert so a known non-survivor does not recreate a loser file (avoids `new` then `removed` every run). The post-pass then **recomputes** clusters from current snapshots and overwrites the map. A pair that no longer matches leaves the map; the former loser’s snapshot is published.

### 4.3 Publish rules

For each computed cluster:

| Situation | Published files |
|-----------|-----------------|
| Size 1 | The snapshot, under the source folder as today |
| Size ≥ 2, no member `manuell_bearbeitet` | Survivor path only. Loser paths deleted if present. Survivor body = `merge_documents`, then `assign_quartier` from survivor coordinates |
| Any member `manuell_bearbeitet: true` | Every manual file in the cluster stays published and **byte-unchanged**. Automatic members **not** published. No union and no `quellen` on a manual file. `status: suppressed_manual`. Two manuals that match remain two cards |

`last_seen` in `state/last_seen.json` is updated for **every** member key that was observed this run. The joined reader still keys off the published file’s `external_id` (the survivor). For a merged cluster, also set `last_seen[survivor_external_id]` to the **maximum** of the members’ `last_seen` values so «Stand» reflects the newest contributing source.

---

## 5. Matching

Compare only records with the same `entitaet`. Never Treffpunkt↔Aktivität.

### 5.1 Lenient name

Operate on `titel.de` (Aktivität/Treffpunkt/Ressource). Organisation `name` is out of scope.

Normalize:

1. Unicode NFKD, strip combining marks (ä→a, é→e).
2. Lowercase.
3. `ß` → `ss`.
4. Hyphens, slashes, punctuation, and underscores → space.
5. Fold street tokens: `str`, `str.`, `strasse`, `straße` (after step 1: `strasse`) → `str`.
6. Collapse whitespace, trim.

Tokenize on spaces. Drop stopwords: `spielplatz`, `park`, `treff`, `treffpunkt`, `quartiertreff`, `jugendtreff`, `gz`.

**Name match** if and only if each side has **at least one remaining token** and Jaccard similarity of the two token sets is ≥ **0.8**. Jaccard is `|A∩B| / |A∪B|` on token **sets** (not bags).

If either side has **zero** remaining tokens, it is **not** a name match. Bare *Spielplatz* vs *Spielplatz* therefore does not merge, even at 0 m. *Spielplatz Helen-Keller-Strasse* vs *Spielplatz Helen Keller Strasse* both yield `{helen, keller, str}` (Jaccard 1.0) and match.

### 5.2 Place

**Treffpunkt and Aktivität:** both must have finite `lat`/`lon`. If an Aktivität has none, inherit from the linked Treffpunkt **after** Treffpunkt clustering (snapshot `treffpunkt_id` remapped). Still missing → no match.

Distance: haversine ≤ **200** metres.

**Ressource:** if both have a non-null `treffpunkt_id` after remap, they match on place iff those ids are equal. Otherwise both must have finite own `lat`/`lon` and haversine ≤ 200 m. One with a Treffpunkt and one with only coordinates: resolve the Treffpunkt’s coordinates and apply 200 m.

### 5.3 Aktivität time

Applied only after name and place match.

| Pair | Match |
|------|--------|
| Both have `start` and `ende` | Closed intervals overlap (end inclusive) |
| Both have `start`, either `ende` missing | Same calendar date in `Europe/Zurich` |
| Both have `wiederholung` | RRULE equal after parsing: compare `FREQ`, `INTERVAL` (default 1), `BYDAY` as a sorted set, `BYHOUR`, `BYMINUTE`, `BYMONTHDAY`, `UNTIL` / `COUNT` if present. Ignore part order and unknown parts |
| One dated, one RRULE | Dated event’s weekday (`Europe/Zurich`) is in the RRULE `BYDAY` (if `BYDAY` absent, do not match). Time-of-day of the dated `start` vs the RRULE entity’s `start` differs by ≤ 30 minutes. If the RRULE entity has no time-of-day on `start`, weekday only |

Two Ping-Pong nights at the same GZ on Tuesday vs Thursday do not match. The same weekly RRULE from two sources does.

### 5.4 Blocking and clustering

Do not compare every title to every title. For geo types, project each point into a grid with cell size `MATCH_RADIUS_M` (200 m): `lat_cell = floor(lat * 111_320 / 200)`, `lon_cell = floor(lon * 111_320 * cos(radians(lat)) / 200)`. Compare a point only to others in the same cell or the eight neighbours (so pairs within 200 m that straddle an edge are not missed). Ressourcen that both have a Treffpunkt id block on that id instead of the grid.

Build an undirected graph of matching pairs, connected components via union-find. That is the cluster.

### 5.5 Survivor

Inside a cluster, survivor is the document with the earliest `first_seen`; ties broken by lexicographic `id`. Copy `id`, `slug`, `source`, `source_url`, `external_id` from that survivor onto the merged document. Never re-slug.

---

## 6. Content merge

`merge_documents(survivor, others) -> dict` is deterministic. Inputs are unmerged snapshots. Output validates against the entity schema.

### 6.1 Field rules

| Field | Rule |
|-------|------|
| `id`, `slug`, `source`, `source_url`, `external_id` | Survivor |
| `first_seen` | Earliest among members, compared as timezone-aware datetimes, not as strings |
| `manuell_bearbeitet` | `false` on auto-merged output (`suppressed_manual` never produces this output) |
| `titel.de` | Survivor display title |
| `beschreibung.de` | Fold: trim, collapse any whitespace run to one space, keep case. If equal, keep one. If one folded string contains the other as a substring, keep the longer original (survivor if same length). Else concatenate original survivor, one blank line, then other members in lexicographic `external_id` order |
| Other locales on `titel` / `beschreibung` | Same as `de`, per locale key. Missing locale on one side: take the other |
| `kategorien` | Set union, sorted |
| `merkmale` | Group by `(gruppe, bezeichnung.de)`; union `werte` uniquely, sort `werte`; groups sorted by `(gruppe, bezeichnung.de)` |
| `oeffnungszeiten` | Group by `bezeichnung.de`; per weekday, prefer non-null, then survivor |
| `bilder` | Unique by `bild_url` if set else `bild_quelle_url`; order = survivor list then others in member order |
| `kontakt.telefonnummern` | Unique union, sorted |
| `kontakt.website`, `kontakt.email` | Prefer non-null; if both set and differ, survivor |
| `weblokalisierung` | Prefer non-null; if both set and differ, survivor |
| `adresse` | Prefer non-null; if both set and differ, survivor |
| `lat`, `lon` | Survivor (place already matched) |
| `quartier`, `kreis`, `ausserhalb_perimeter` | Copied from the survivor snapshot into `merge_documents`. The store then runs existing `assign_quartier(lat, lon, geojson)` on the merged document so the published file matches a fresh transform |
| `start`, `ende`, `wiederholung` | Survivor (time already matched) |
| `treffpunkt_id` | Remapped survivor Treffpunkt id when the original pointed at a clustered loser; else survivor’s value |
| `lizenz` | Most restrictive among members: `proprietaer` > `unklar` > `cc-by-sa` > `cc-by` > `cc0`. Any other string ranks as `unklar`. This **may differ** from the survivor source’s own license |
| `quellen` | See §6.2 |
| Other optional fields | Prefer non-null; conflict → survivor |

Array uniqueness uses the serialized JSON of each element after `sort_keys` unless a row above names a key.

### 6.2 Provenance

Set `quellen` only when the cluster has ≥ 2 members **and** `status` is `merged`. Omit the field on unclustered files and on `suppressed_manual`.

Each entry:

```json
{
  "source": "src-b",
  "source_url": "https://example.org/dataset",
  "external_id": "src-b:poi-9",
  "lizenz": "cc0"
}
```

Sorted by `external_id`. Includes the survivor. Required top-level `source` / `source_url` / `external_id` stay the survivor’s. Top-level `lizenz` is the restrictiveness result from §6.1, not necessarily the survivor source’s original value.

Schema: optional array, `minItems` 2, `additionalProperties` false on items, all four keys required.

### 6.3 `treffpunkt_id` remap

After Treffpunkt clusters are known, rewrite Aktivität and Ressource **snapshots** in memory: if `treffpunkt_id` equals a loser’s entity `id`, replace with the survivor’s `id`. Then cluster those types. Published Aktivität/Ressource files use the remapped id so related lists and filters keep working.

---

## 7. Presentation and exports

**Cards, map, agenda, search:** unchanged helpers over `loadEntities`. One published file → one card / pin. Card Quelle stays `publicQuelleHref` on the survivor (one link).

**Detail** (`treffpunkt`, `aktivitaet`, `ressource`): if `quellen` is a non-empty array, render every entry whose `source_url` passes `isPublicWebpage`, link text `quelleLinkText` (hostname). Deduplicate identical hrefs, keep first in `quellen` order. If `quellen` is absent, keep today’s single Quelle line from `publicQuelleHref`.

**Korrekturhinweis:** still one «Stimmt etwas nicht?» on the published entity.

**GeoJSON:** one Feature; add `properties.quellen` when the entity has it. Do not add `beschreibung`. ICS: one `VEVENT` per published Aktivität; `URL` remains `publicQuelleHref` of the survivor.

**Losing slugs:** 404. No aliases, no HTTP redirects in this slice.

---

## 8. Run report

Add an instance-level `dedup` object on `build_report` (alongside `sources`, not inside a source):

```json
{
  "clusters": 3,
  "merged_members": 6,
  "suppressed_manual": 1
}
```

- `clusters`: count of `status: merged` clusters.
- `merged_members`: sum of member counts in those clusters (includes survivors).
- `suppressed_manual`: count of `suppressed_manual` clusters.

A non-survivor that was not upserted because it belongs to a cluster counts as that source’s `unchanged`. Deleting a loser file in the post-pass does **not** increment source `removed` (the source still listed the record). On the first run that discovers a cluster, both records may upsert and the post-pass then deletes the loser; still do not count that delete as `removed`. Alert `kind: dedup_suppressed_manual`, `severity: warn`, naming both `external_id`s, when an automatic record is withheld because of a manual file.

Dedup failures (I/O, schema on merged output) are `severity: alert`, source status stays `ok` for ingest that already succeeded; the merged file is not published and losers are left as they were **before this post-pass** (fail closed: duplicates may remain for one run rather than deleting survivors).

---

## 9. Error handling

- Missing coordinates or title → that pair does not match; no error.
- Invalid RRULE on one Aktivität → time rule fails; they do not match; existing Termin validation still applies at transform.
- `merge_documents` output fails entity schema → do not publish the merge; keep pre-pass files; alert as §8.
- `manuell_bearbeitet` on any member → §4.3. Never patch the manual JSON, including not adding `quellen`.
- Partial instance (only one of two overlapping sources due): cluster against **all** snapshots, including sources not run this time. A Park snapshot from last month still merges with today’s Spielplatz snapshot.

---

## 10. Acceptance tests

Offline fixtures only. No `CHREISPLUS_LIVE_OPENDATA`. Pair payloads live under `core/fixtures/dedup/`. Unit tests for matching and `merge_documents` in `core/tests/transform/test_dedup.py`. Runner/store publish tests in `core/tests/store/test_dedup.py`.

| Case | Expect |
|------|--------|
| *Spielplatz Helen-Keller-Strasse* and *Spielplatz Helen Keller Strasse*, 40 m apart | One published Treffpunkt; `quellen` length 2; one `beschreibung` if texts equal |
| Same pair, 500 m apart | Two published files; no `quellen` |
| *Spielplatz* and *Spielplatz*, 10 m apart (no distinctive token) | Two files |
| Different `merkmale.werte`, same group | Union, no duplicate values |
| Different `beschreibung.de`, neither contains the other | Concatenation, survivor first, one blank line, no repeated identical paragraph |
| Two Aktivitäten, same title and pin, Tuesday vs Thursday starts | Two files |
| Two Aktivitäten, same title and pin, same weekly `BYDAY` | One file |
| Two Ressourcen, same title, same `treffpunkt_id` | One file |
| Two Ressourcen, same title, different `treffpunkt_id` | Two files |
| Treffpunkt cluster then Aktivität `treffpunkt_id` pointing at loser | Published Aktivität references survivor `id` |
| Second `--force` run, unchanged sources | Empty diff under `data/`; cluster map members identical; no loser file |
| Manual Treffpunkt matching an automatic one | Manual JSON bytes unchanged; automatic not published; `suppressed_manual` |
| Source B disappears from a successful non-empty fetch | B snapshot gone; if it was clustered, survivor republished from remaining member(s) without B’s unique prose |
| `beispiel-stadt` / existing fixture sources with no overlaps | Zero `dedup.clusters`; behaviour unchanged |

Update the comment in `core/tests/live/test_zuerich_opendata_live.py` that currently says cross-source deduplication is out of scope. Do not add live assertions on exact merge counts (editorial churn). A later supervised Zürich run may spot-check Helen-Keller-style playgrounds; that is not a CI gate.

Frontend tests: a fixture entity with two `quellen` hrefs renders two Quelle links on the Treffpunkt detail page; a card still has at most one Quelle marker-link.

---

## 11. Implementation notes (not extra scope)

- Pure functions in `transform/dedup.py` are unit-tested without the runner.
- Haversine in metres; 200 is a named constant (`MATCH_RADIUS_M`).
- Jaccard uses sets of tokens, not bags.
- Grid blocking must not miss pairs within 200 m that straddle a cell edge (hence neighbouring cells).
- Feldreferenz follow-up (Notion, not this repo): document optional `quellen` and that `external_id` remains the **ingest** key, not the only published identity.

---

## 12. Out of scope recap vs the concept

The concept’s transformation chain is mapping → geocoding → categories → **Deduplizierung** → validation. This slice implements Deduplizierung **after** per-record validate+upsert, because matching needs other sources’ coordinates and Treffpunkt ids. Validation of the merged document still runs before it replaces losers. That is the same guarantee (invalid records are not published), applied to the merged payload.
