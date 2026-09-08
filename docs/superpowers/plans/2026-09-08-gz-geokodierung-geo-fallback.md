# GZ Source Geo Enrichment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enrich all 17 GZ Treffpunkte with GZ-published WGS84 coordinates, retain list-page addresses, and let quartier ICS inherit a linked Treffpunkt's stored quartier at export time.

**Architecture:** Extend crawl sources with declarative secondary-page exact joins and add a source-configured geo preparation step before the existing `assign_quartier`. Carry non-fatal record issues through typed adapter/transform outcomes into the run report. Keep canonical Aktivitäten unchanged and share one effective-quartier resolver between filtering and export slicing.

**Tech Stack:** Python 3.12, dataclasses, JSON Schema 2020-12, selectolax, pytest, Astro 5, TypeScript 7, Vitest.

## Global Constraints

- Shared core must not import or hardcode `instance-zuerich` or `gz-zh-standorte`.
- `assign_quartier(lat, lon, geojson)` remains the only point-in-polygon implementation.
- Runtime HTTP must use `get_payload` and the existing `http.yml` policy.
- Tests and CI must be fixture-only and perform no network requests.
- Join matching is exact URL equality after the existing `urljoin`; no title/address fuzzy matching.
- Primary values win over enrichment values.
- Invalid coordinate pairs become `lat: null` and `lon: null` together and produce a visible record alert.
- A required enrichment fetch or zero-row extraction failure aborts the source before any upsert.
- `enrichments[].required` and `geo.required` are aggregate guards, not per-record flags: no usable join key, zero primary matches, or a batch that resolves zero coordinates aborts the source before any upsert; partial misses stay non-fatal and there is no match-ratio threshold.
- Canonical Aktivitäten must not receive copied Treffpunkt geo fields.
- Do not stage or commit `.superpowers/`, `graphify-out/`, test results, generated instance data/state, caches, or unrelated handovers.

---

## File Structure

### New files

- `core/src/chreisplus/issues.py` — shared non-fatal record issue type.
- `core/src/chreisplus/adapters/result.py` — typed adapter batch.
- `core/src/chreisplus/transform/source_geo.py` — numeric conversion, WGS84 checks, configured bounds checks, and geo issue creation.
- `core/fixtures/gz-zh-standorte-map.html` — offline GZ map-marker fixture with 17 coordinates.
- `core/web/src/lib/geo/effective.ts` — shared effective-quartier resolver.
- `core/web/test/effective-geo.test.ts` — resolver precedence and reference tests.

### Modified files

- `core/schemas/quelle.json` — `enrichments` and `geo` contracts.
- `core/src/chreisplus/register/models.py` — immutable configuration types.
- `core/src/chreisplus/register/loader.py` — validated YAML-to-model conversion.
- `core/src/chreisplus/adapters/crawl.py` — exact enrichment join and issues.
- `core/src/chreisplus/adapters/registry.py` — `fetch_batch` while retaining `fetch` compatibility.
- `core/src/chreisplus/transform/pipeline.py` — `TransformOutcome` and geo preparation.
- `core/src/chreisplus/report.py` — detailed alert payloads and optional geo counts.
- `core/src/chreisplus/runner.py` — consume adapter/transform issues and count resolved geo.
- `core/tests/register/test_loader.py` — source contract tests.
- `core/tests/adapters/test_crawl.py` — enrichment behavior tests.
- `core/tests/transform/test_pipeline.py` — geo conversion and issue tests.
- `core/tests/test_runner.py` — report, partial-success, and fatal-fetch behavior.
- `core/fixtures/gz-zh-standorte.html` — 17 primary GZ rows with addresses.
- `core/tests/test_e2e_gz_zh.py` — offline 17/0 and idempotency proof.
- `core/tests/test_zuerich_gz_quellen_load.py` — production source shape assertions.
- `instance-zuerich/quellen/gz-zh-standorte.yml` — GZ list/map join and Zürich bounds.
- `core/web/src/lib/filter/apply.ts` — import/re-export shared resolver.
- `core/web/src/lib/export/build.ts` — effective-quartier slicing.
- `core/web/test/filter.test.ts` — import continuity.
- `core/web/test/export.test.ts` — quartier ICS fallback tests.

---

### Task 1: Source configuration contracts

**Files:**
- Modify: `core/schemas/quelle.json`
- Modify: `core/src/chreisplus/register/models.py`
- Modify: `core/src/chreisplus/register/loader.py`
- Test: `core/tests/register/test_loader.py`

**Interfaces:**
- Produces: `CrawlEnrichment`, `GeoBounds`, `GeoConfig`.
- Produces on `Source`: `enrichments: tuple[CrawlEnrichment, ...]` and `geo: GeoConfig | None`.
- `CrawlEnrichment` fields: `url`, `item_selector`, `selectors`, `primary_key`, `enrichment_key`, `fields`, `required`.

- [ ] **Step 1: Write failing schema and loader tests**

Add a valid crawl YAML test with:

```python
ENRICHED_CRAWL = CRAWL + """
enrichments:
  - url: file:standorte-map.html
    item_selector: "#map .marker[data-lat][data-lng]"
    selectors:
      url: a::attr(href)
      lat: ::attr(data-lat)
      lon: ::attr(data-lng)
    join:
      primary: url
      enrichment: url
    fields: [lat, lon]
    required: true
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
"""

def test_loads_crawl_enrichment_and_geo(tmp_path: Path):
    path = tmp_path / "source.yml"
    path.write_text(ENRICHED_CRAWL, encoding="utf-8")
    source = load_quelle_file(path)
    assert source.enrichments[0].primary_key == "url"
    assert source.enrichments[0].fields == ("lat", "lon")
    assert source.enrichments[0].required is True
    assert source.geo is not None
    assert source.geo.bounds.min_lat == 47.30
```

Add schema-validation tests proving that an enrichment is rejected when
`fields` is empty, either join key is missing, `required` is not boolean, or
`enrichments` appears on a non-crawl source. Add loader tests asserting
`ValueError("geo bounds are inverted")` for `min_lat >= max_lat` and
`min_lon >= max_lon`.

- [ ] **Step 2: Run the tests and verify failure**

Run:

```bash
uv run --project core pytest core/tests/register/test_loader.py -q
```

Expected: FAIL because `enrichments`/`geo` are unknown schema properties and
`Source` has no corresponding attributes.

- [ ] **Step 3: Add immutable configuration models**

Add to `models.py`:

```python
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
```

Append defaulted fields to `Source`:

```python
enrichments: tuple[CrawlEnrichment, ...] = ()
geo: GeoConfig | None = None
```

- [ ] **Step 4: Extend the JSON Schema and loader**

Define `enrichments` as a non-empty array whose items disallow unknown keys,
require all seven keys shown in `ENRICHED_CRAWL`, require non-empty selector
maps and unique non-empty `fields`. Define `geo.bounds` with all four numeric
keys and no additional properties. Constrain latitude values to `[-90, 90]`
and longitude values to `[-180, 180]`; keep `enrichments: false` in the
non-crawl branch.

Add loader helpers:

```python
def _load_enrichments(raw: dict) -> tuple[CrawlEnrichment, ...]:
    return tuple(
        CrawlEnrichment(
            url=item["url"],
            item_selector=item["item_selector"],
            selectors=dict(item["selectors"]),
            primary_key=item["join"]["primary"],
            enrichment_key=item["join"]["enrichment"],
            fields=tuple(item["fields"]),
            required=item["required"],
        )
        for item in raw.get("enrichments", [])
    )


def _load_geo(raw: dict) -> GeoConfig | None:
    value = raw.get("geo")
    if value is None:
        return None
    bounds = value["bounds"]
    if (
        bounds["min_lat"] >= bounds["max_lat"]
        or bounds["min_lon"] >= bounds["max_lon"]
    ):
        raise ValueError("geo bounds are inverted")
    return GeoConfig(
        required=value["required"],
        bounds=GeoBounds(**bounds),
    )
```

Pass both values into `Source(...)`.

- [ ] **Step 5: Run focused tests**

Run:

```bash
uv run --project core pytest core/tests/register/test_loader.py core/tests/test_zuerich_gz_quellen_load.py -q
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add core/schemas/quelle.json core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py core/tests/register/test_loader.py
git commit -m "feat(core): define crawl enrichment and geo source config"
```

---

### Task 2: Exact crawl enrichment

**Files:**
- Create: `core/src/chreisplus/issues.py`
- Create: `core/src/chreisplus/adapters/result.py`
- Modify: `core/src/chreisplus/adapters/crawl.py`
- Modify: `core/src/chreisplus/adapters/registry.py`
- Test: `core/tests/adapters/test_crawl.py`

**Interfaces:**
- Produces in `chreisplus.issues`: `RecordIssue(kind, severity, external_id, fields, message)`.
- Produces: `AdapterBatch(records: list[dict[str, Any]], issues: list[RecordIssue])`.
- Produces: `registry.fetch_batch(source, fixtures_dir, http) -> AdapterBatch`.
- Retains: `registry.fetch(...) -> list[dict[str, Any]]`.

- [ ] **Step 1: Write failing exact-join tests**

Construct primary and map HTML in `tmp_path`, configure one
`CrawlEnrichment`, then assert:

```python
batch = fetch_batch(source, tmp_path)
assert batch.records == [
    {
        "title": "GZ A",
        "url": "https://example.org/gz-a/",
        "address": "A-Strasse 1",
        "lat": "47.40",
        "lon": "8.50",
    }
]
assert batch.issues == []
```

Add tests with these exact outcomes:

```python
assert missing.records[0]["lat"] is None
assert missing.issues[0].kind == "enrichment_missing"
assert ambiguous.issues[0].kind == "enrichment_ambiguous"
assert conflict.records[0]["lat"] == "47.41"
assert conflict.issues[0].kind == "enrichment_conflict"
```

Also assert that a required enrichment yielding zero selected rows raises:

```python
with pytest.raises(ValueError, match="required enrichment extracted zero records"):
    fetch_batch(source, tmp_path)
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
uv run --project core pytest core/tests/adapters/test_crawl.py -q
```

Expected: FAIL because `fetch_batch`, `AdapterBatch`, and join behavior do not
exist.

- [ ] **Step 3: Add adapter result types and registry compatibility**

Create `issues.py`:

```python
@dataclass(frozen=True)
class RecordIssue:
    kind: str
    severity: str
    external_id: str | None
    fields: tuple[str, ...]
    message: str
```

Create `adapters/result.py`, importing `RecordIssue` from
`chreisplus.issues`:

```python
@dataclass
class AdapterBatch:
    records: list[dict[str, Any]]
    issues: list[RecordIssue] = field(default_factory=list)
```

In `registry.py`, add `fetch_batch`. For `crawl`, call `crawl.fetch_batch`;
for every other adapter, wrap the existing list in `AdapterBatch`. Keep
`fetch` as:

```python
return fetch_batch(source, fixtures_dir, http).records
```

- [ ] **Step 4: Refactor crawl extraction and implement exact joins**

Generalize `_extract_page` to accept explicit `item_selector` and `selectors`.
Keep the current pagination behavior for primary records. Add:

```python
def _apply_enrichment(
    records: list[dict[str, Any]],
    enrichment: CrawlEnrichment,
    fixtures_dir: Path,
    http: HttpConfig | None,
) -> list[RecordIssue]:
```

Fetch and extract the enrichment once. If `required` and no rows are
extracted, raise the exact error tested above. Build
`dict[str, list[dict]]` by `enrichment_key`. For each primary record:

```python
key = record.get(enrichment.primary_key)
matches = index.get(str(key), []) if key is not None else []
```

No match and multiple matches create the tested issues using the primary join
key as `external_id`. One match fills only configured fields whose primary
value is `None`; unequal non-null values create `enrichment_conflict` and keep
the primary value.

Return `AdapterBatch` from `crawl.fetch_batch`, and retain `crawl.fetch` as a
records-only wrapper.

- [ ] **Step 5: Run all adapter tests**

Run:

```bash
uv run --project core pytest core/tests/adapters -q
```

Expected: PASS with no network access.

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/issues.py core/src/chreisplus/adapters/result.py core/src/chreisplus/adapters/crawl.py core/src/chreisplus/adapters/registry.py core/tests/adapters/test_crawl.py
git commit -m "feat(core): join crawl enrichment pages exactly"
```

---

### Task 3: Geo preparation before quartier assignment

**Files:**
- Create: `core/src/chreisplus/transform/source_geo.py`
- Modify: `core/src/chreisplus/transform/pipeline.py`
- Modify: `core/tests/transform/test_pipeline.py`
- Test: `core/tests/transform/test_pipeline.py`

**Interfaces:**
- Consumes: shared `RecordIssue`.
- Produces: `prepare_source_geo(doc, config) -> tuple[dict, list[RecordIssue]]`.
- Produces: `TransformOutcome(document, issues)`.
- Changes: `transform_record(...) -> TransformOutcome | TransformError`.

- [ ] **Step 1: Write failing geo preparation tests**

Create a helper source with `geo=GeoConfig(...)`. Add tests:

```python
result = transform_record(
    {"id": "a", "title": "A", "lat": "47.38", "lon": "8.54"},
    source,
    INSTANCE,
    now_iso=NOW,
)
assert isinstance(result, TransformOutcome)
assert result.document["lat"] == 47.38
assert result.document["lon"] == 8.54
assert result.document["quartier"] == "Testquartier"
assert result.issues == []
```

Parameterize invalid inputs and expected kinds:

```python
[
    ((None, None), "geo_missing"),
    (("47.38", None), "geo_invalid"),
    (("north", "8.54"), "geo_invalid"),
    (("nan", "8.54"), "geo_invalid"),
    (("91", "8.54"), "geo_invalid"),
    (("47.50", "8.54"), "geo_implausible"),
]
```

For every case assert both output coordinates are `None`, quartier/kreis are
`None`, and exactly one warning issue exists. Add a control test proving a
source without `geo` preserves its existing coordinate values and quartier
assignment.

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
uv run --project core pytest core/tests/transform/test_pipeline.py -q
```

Expected: FAIL because transform outcomes and geo preparation do not exist.

- [ ] **Step 3: Implement source geo preparation**

In `source_geo.py`, import `RecordIssue` from `chreisplus.issues`, reject
booleans, parse `int`/`float`/numeric strings with `float`, require
`math.isfinite`, enforce latitude `[-90, 90]`, longitude `[-180, 180]`, then
configured bounds. Use:

```python
def _clear(doc: dict) -> dict:
    out = dict(doc)
    out["lat"] = None
    out["lon"] = None
    return out
```

Return one issue with `severity="warn"` and fields `("lat", "lon")` for each
invalid pair. Return finite floats and no issue for valid pairs.

- [ ] **Step 4: Integrate the typed transform outcome**

Import `RecordIssue` and add only the outcome dataclass to `pipeline.py`:

```python
@dataclass(frozen=True)
class TransformOutcome:
    document: dict
    issues: tuple[RecordIssue, ...]
```

Immediately after `normalize(doc)`:

```python
issues: list[RecordIssue] = []
if source.geo is not None:
    doc, issues = prepare_source_geo(doc, source.geo)
```

Keep `assign_quartier` directly afterward. Return:

```python
return TransformOutcome(document=doc, issues=tuple(issues))
```

Update existing successful pipeline assertions from `result["field"]` to
`result.document["field"]`; keep all `TransformError` assertions unchanged.

- [ ] **Step 5: Run transform and geo tests**

Run:

```bash
uv run --project core pytest core/tests/transform core/tests/geo -q
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/transform/source_geo.py core/src/chreisplus/transform/pipeline.py core/tests/transform/test_pipeline.py
git commit -m "feat(core): validate source coordinates before quartier assignment"
```

---

### Task 4: Runner alerts and geo counts

**Files:**
- Modify: `core/src/chreisplus/report.py`
- Modify: `core/src/chreisplus/runner.py`
- Test: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `fetch_batch(...) -> AdapterBatch`.
- Consumes: `TransformOutcome.document` and `.issues`.
- Produces source report: `"geo": {"resolved": int, "unresolved": int}` for
  geo-configured sources; omit `geo` for other sources.
- Produces detailed alerts with `kind`, `severity`, `external_id`, `fields`,
  and `message`.

- [ ] **Step 1: Write failing runner integration tests**

Add a crawl source using fixture primary/map pages and `geo.required: true`.
Assert one good and one missing marker produce:

```python
assert code == 0
src = source_by_id(report, "orte")
assert src["status"] == "ok"
assert src["geo"] == {"resolved": 1, "unresolved": 1}
assert any(
    item["kind"] == "geo_missing"
    and item["external_id"] == "orte:https://example.org/gz-b/"
    for item in src["alerts"]
)
```

Read the written `gz-b` document and assert `lat`/`lon` are null. Add a second
test that seeds successful data, then makes the required map fixture empty and
asserts source failure plus byte-identical `data`, `source_runs.json`, and
`last_seen.json`. Add a dry-run test using the same partial fixture and assert
that its `geo` counts and alert kinds equal the real run while data/state bytes
remain unchanged.

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
uv run --project core pytest core/tests/test_runner.py -q
```

Expected: FAIL because the runner still consumes a list and has no geo report.

- [ ] **Step 3: Extend report construction**

Change `alert` to accept optional details:

```python
def alert(kind: str, severity: str, **details: object) -> dict:
    return {"kind": kind, "severity": severity, **details}
```

Add `geo: dict[str, int] | None = None` to `source_report`; only add the `geo`
key when the argument is not `None`, preserving old report bytes for
non-geo sources.

- [ ] **Step 4: Consume batches and outcomes in the runner**

Import and call `fetch_batch` in `_fetch_with_timeout`. Start source alerts
with converted adapter issues. In the record loop, consume
`TransformOutcome`, append its issues with the already namespaced
`external_id`, then upsert `outcome.document`.

For geo sources, count a transformed record as resolved only when both values
are non-boolean finite numbers:

```python
resolved_geo += int(_finite_geo(document))
unresolved_geo += int(not _finite_geo(document))
```

Pass the final counts to `source_report`. Ensure dry-run follows the identical
transform/count path and only suppresses writes.

- [ ] **Step 5: Run runner and CLI tests**

Run:

```bash
uv run --project core pytest core/tests/test_runner.py core/tests/test_cli.py -q
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add core/src/chreisplus/report.py core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "feat(core): report record geo issues and resolution counts"
```

---

### Task 5: Configure and prove all 17 GZ Treffpunkte

**Files:**
- Modify: `instance-zuerich/quellen/gz-zh-standorte.yml`
- Modify: `core/fixtures/gz-zh-standorte.html`
- Create: `core/fixtures/gz-zh-standorte-map.html`
- Modify: `core/tests/test_e2e_gz_zh.py`
- Modify: `core/tests/test_zuerich_gz_quellen_load.py`

**Interfaces:**
- Consumes the Task 1 YAML contract.
- Produces fixture and production source behavior with 17 resolved records.

- [ ] **Step 1: Expand the offline fixtures**

Represent these exact URL/coordinate triples as `.marker` elements in
`gz-zh-standorte-map.html`:

```python
GZ_COORDS = {
    "affoltern": (47.4245125, 8.510871899999984),
    "bachwiesen": (47.3800473, 8.486118799999986),
    "buchegg": (47.3990046, 8.53505819999998),
    "gruenau": (47.39598729999999, 8.48998240000003),
    "heuried": (47.3671392, 8.503735799999959),
    "hirzenbach": (47.4026461, 8.5917793),
    "hoengg": (47.4022872, 8.497499400000038),
    "hottingen": (47.36945069999999, 8.556217899999979),
    "leimbach": (47.32626760000001, 8.514247800000021),
    "loogarten": (47.3884266, 8.472587999999973),
    "oerlikon": (47.4078169, 8.545733700000028),
    "riesbach": (47.35919200000001, 8.554068700000016),
    "schindlergut": (47.38672469999999, 8.53616969999996),
    "seebach": (47.42454610000001, 8.544013800000016),
    "wipkingen": (47.39300939999999, 8.51956759999996),
    "witikon": (47.3600097, 8.594199300000014),
    "wollishofen": (47.34504039999999, 8.535839200000055),
}
```

Each marker has `data-lat`, `data-lng`, and
`<a href="https://example.org/gz-<slug>/">`. Expand the primary fixture to the
same 17 URLs with non-empty title and address. Keep activities for Oerlikon
and Affoltern.

- [ ] **Step 2: Write failing production-shape and E2E assertions**

Update the test fixture source to use the primary file and:

```yaml
enrichments:
  - url: file:gz-zh-standorte-map.html
    item_selector: "#map .marker[data-lat][data-lng]"
    selectors:
      url: a::attr(href)
      lat: ::attr(data-lat)
      lon: ::attr(data-lng)
    join:
      primary: url
      enrichment: url
    fields: [lat, lon]
    required: true
geo:
  required: true
  bounds:
    min_lat: 47.30
    max_lat: 47.45
    min_lon: 8.44
    max_lon: 8.63
```

Assert:

```python
src = next(item for item in report["sources"] if item["id"] == "gz-zh-standorte")
assert src["geo"] == {"resolved": 17, "unresolved": 0}
assert src["alerts"] == []
assert len(treffpunkte) == 17
assert all(isinstance(t["lat"], float) for t in treffpunkte)
assert all(t["quartier"] is not None and t["kreis"] is not None for t in treffpunkte)
```

Retain the existing byte-identical second-run assertion. Extend
`test_zuerich_gz_quellen_load.py` to assert production enrichment URL, mapping,
required flag, and bounds.

- [ ] **Step 3: Run tests and verify failure**

Run:

```bash
uv run --project core pytest core/tests/test_e2e_gz_zh.py core/tests/test_zuerich_gz_quellen_load.py -q
```

Expected: FAIL until source configuration and fixtures agree.

- [ ] **Step 4: Update the production GZ source**

Keep the current list URL/selectors and address mapping. Add `lat`/`lon`
mapping, the exact enrichment block above with live URL
`https://gz-zh.ch/standorte/`, and the exact Zürich bounds above. Remove
redundant null defaults for `lat`/`lon`; absent mapped fields already become
null.

- [ ] **Step 5: Run the offline GZ proof twice**

Run:

```bash
uv run --project core pytest core/tests/test_e2e_gz_zh.py core/tests/test_zuerich_gz_quellen_load.py -q
```

Expected: PASS, including 17/0 and byte-identical idempotency.

- [ ] **Step 6: Commit**

```bash
git add instance-zuerich/quellen/gz-zh-standorte.yml core/fixtures/gz-zh-standorte.html core/fixtures/gz-zh-standorte-map.html core/tests/test_e2e_gz_zh.py core/tests/test_zuerich_gz_quellen_load.py
git commit -m "feat(zuerich): enrich all GZ Treffpunkte with source coordinates"
```

---

### Task 6: Shared effective-quartier resolver

**Files:**
- Create: `core/web/src/lib/geo/effective.ts`
- Create: `core/web/test/effective-geo.test.ts`
- Modify: `core/web/src/lib/filter/apply.ts`
- Modify: `core/web/test/filter.test.ts`

**Interfaces:**
- Produces: `effectiveQuartier(entity, byId) -> string | null`.
- Retains: `entityQuartier` as an alias export from `filter/apply.ts`.

- [ ] **Step 1: Write failing focused resolver tests**

Test these entities:

```typescript
const place = entity({ id: "tp_a", entitaet: "treffpunkt", quartier: "Altstadt" });
const inherited = entity({ id: "ak_a", entitaet: "aktivitaet", treffpunkt_id: "tp_a" });
const own = entity({
  id: "ak_b",
  entitaet: "aktivitaet",
  quartier: "Enge",
  treffpunkt_id: "tp_a",
});
const missing = entity({ id: "ak_c", entitaet: "aktivitaet", treffpunkt_id: "tp_missing" });
```

Assert:

```typescript
expect(effectiveQuartier(place, byId)).toBe("Altstadt");
expect(effectiveQuartier(inherited, byId)).toBe("Altstadt");
expect(effectiveQuartier(own, byId)).toBe("Enge");
expect(effectiveQuartier(missing, byId)).toBeNull();
```

Add a typfalsche reference test pointing at an Aktivität and expect null.

- [ ] **Step 2: Run tests and verify failure**

Run:

```bash
npm --prefix core/web test -- test/effective-geo.test.ts
```

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Move the resolver without changing semantics**

Create:

```typescript
import { stringField } from "../detail/accessors";
import { resolveRef } from "../detail/related";
import type { JoinedEntity } from "../types";

export function effectiveQuartier(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  if (entity.entitaet === "treffpunkt") return stringField(entity, "quartier");
  if (entity.entitaet === "aktivitaet") {
    const own = stringField(entity, "quartier");
    if (own !== null) return own;
  }
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") return null;
  return stringField(treffpunkt, "quartier");
}
```

In `filter/apply.ts`, import `effectiveQuartier`, export:

```typescript
export const entityQuartier = effectiveQuartier;
```

and call `effectiveQuartier` in `applyFilter`. Keep the existing filter test
imports valid.

- [ ] **Step 4: Run resolver and filter tests**

Run:

```bash
npm --prefix core/web test -- test/effective-geo.test.ts test/filter.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/geo/effective.ts core/web/test/effective-geo.test.ts core/web/src/lib/filter/apply.ts core/web/test/filter.test.ts
git commit -m "refactor(web): share effective quartier resolution"
```

---

### Task 7: Quartier ICS export-time inheritance

**Files:**
- Modify: `core/web/src/lib/export/build.ts`
- Modify: `core/web/test/export.test.ts`

**Interfaces:**
- Consumes: `effectiveQuartier(entity, byId)`.
- Consumes: `indexById(entities)`.
- Changes only quartier ICS membership; all-activities and category ICS remain
  canonical-field based.

- [ ] **Step 1: Write failing export tests**

In the `buildExports` suite, create a linked Treffpunkt and activities:

```typescript
const place = tp({ id: "tp_q", quartier: "Testquartier" });
const inherited = {
  ...oneOff,
  id: "ak_inherited",
  external_id: "src:event-inherited",
  quartier: null,
  treffpunkt_id: "tp_q",
};
const ownElsewhere = {
  ...oneOff,
  id: "ak_own",
  external_id: "src:event-own",
  quartier: "Anderes Quartier",
  treffpunkt_id: "tp_q",
};
```

Build exports with these entities and assert the Testquartier ICS contains
`ak_inherited@chreisplus` but not `ak_own@chreisplus`. Add a missing Treffpunkt
case and expect exclusion. Rebuild after changing only `place.quartier` and
assert membership moves without modifying `inherited`.

- [ ] **Step 2: Run test and verify failure**

Run:

```bash
npm --prefix core/web test -- test/export.test.ts
```

Expected: FAIL because `buildExports` compares `e.quartier` directly.

- [ ] **Step 3: Implement export-time resolution**

Import:

```typescript
import { indexById } from "../detail/related";
import { effectiveQuartier } from "../geo/effective";
```

Build the index once:

```typescript
const byId = indexById(entities);
```

Change only the quartier slice:

```typescript
const slice = aktivitaeten.filter(
  (entity) => effectiveQuartier(entity, byId) === q.name,
);
```

- [ ] **Step 4: Run export, filter, and map suites**

Run:

```bash
npm --prefix core/web test -- test/export.test.ts test/filter.test.ts test/karte.test.ts
```

Expected: PASS. Existing map fallback and filter behavior remain unchanged.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/export/build.ts core/web/test/export.test.ts
git commit -m "feat(web): inherit Treffpunkt quartier in ICS exports"
```

---

### Task 8: Full verification, live acceptance, and review

**Files:**
- No intended source changes; fix only failures caused by Tasks 1–7.
- Inspect without committing: `instance-zuerich/state/run-report.json`
- Inspect without committing: generated `instance-zuerich/data/**`

**Interfaces:**
- Verifies all acceptance criteria and produces no generated commit content.

- [ ] **Step 1: Run Python formatting, lint, and full tests**

Run:

```bash
uv run --project core ruff format --check core/src core/tests
uv run --project core ruff check core/src core/tests
uv run --project core pytest core/tests -q
```

Expected: all commands exit 0.

- [ ] **Step 2: Run web lint, typecheck, and full tests**

Run:

```bash
npm --prefix core/web run lint
npm --prefix core/web run typecheck
npm --prefix core/web test
```

Expected: all commands exit 0.

- [ ] **Step 3: Perform the supervised live pipeline run**

Run:

```bash
uv run --project core chreisplus run --instance instance-zuerich --force
```

Expected: exit 0; `gz-zh-standorte` status `ok`; report geo counts exactly
`{"resolved": 17, "unresolved": 0}`; no GZ geo warning alerts.

- [ ] **Step 4: Inspect representative live records**

Read generated records for Affoltern, Oerlikon, Leimbach, and Witikon. Verify:

```text
lat/lon are finite
adresse is non-empty
quartier and kreis are non-null
ausserhalb_perimeter is false
```

Compare their coordinates against the public GZ map values recorded in the
design spec. Do not edit or stage generated data.

- [ ] **Step 5: Build the Zürich web instance**

Run:

```bash
CHREISPLUS_INSTANCE=../../instance-zuerich npm --prefix core/web run build
```

Expected: build and Pagefind indexing exit 0.

- [ ] **Step 6: Verify representative web behavior**

Serve or preview the built app and verify one linked GZ activity:

```text
appears under its Treffpunkt's quartier filter
produces a map pin through treffpunkt_id
is present in the matching export/quartier/<slug>.ics
map feature IDs remain a subset of the filtered list IDs
```

- [ ] **Step 7: Check repository hygiene**

Run:

```bash
git status --short
git diff --check
```

Expected: only intended source/test files differ from the task commits;
generated data/state, `.superpowers`, `graphify-out`, and test-results are not
staged.

- [ ] **Step 8: Run Bugbot and address valid findings**

Invoke the repository's Bugbot review workflow on branch changes. For every
finding, verify it against the accepted spec and tests before changing code.
Re-run the focused test for any changed area, then repeat Steps 1–2.

- [ ] **Step 9: Commit only review fixes if needed**

```bash
git add -p
git diff --cached --check
git commit -m "fix: address GZ geo review findings"
```

If Bugbot finds no valid issue, create no empty commit.
