# chreisplus — Prerender-Menge & On-Demand-Fallback

Date: 2026-09-01  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Entscheid: Prerender-Menge und On-Demand-Fallback*, *Skalierungsannahmen*, *Abnahmekriterien*  
Supersedes (emit policy only): Block 2.5 §3.3, 2.6 §4.1, 2.7 static-path rules; Block 2.1 `output: "static"` wording where it implied «every valid filter URL is a file».

This document is the implementation spec for **build-time and delivery policy** only. Filter grammar, `applyFilter`, UI, sitemap simple-facet rules, and Block 4 mail filter strings are unchanged unless noted below.

---

## 1. Problem & goal

**Problem.** `enumerateFilterStates` produces the full cross product (category subsets × quartiers × typ × zeit × three mounts). For `instance-zuerich` that is ~17 919 filter states × three views ≈ **53 700 HTML pages**, most with zero hits. `applyFilter` over all states is ~5–6 s; Astro rendering and writing files is the bottleneck (aborted run: ~1 508 pages in `dist/de/agenda/` alone before stop).

**Goal (product).** Zürich build **&lt; 10 minutes**. Valid filter URLs keep working without JavaScript; valid zero-hit URLs still show **Keine Einträge.** Availability when Node is down must not collapse the site — only «exotic» empty filter combinations may fail.

**Separation (Notion).**

| Layer | Owns |
|-------|------|
| **Specification** | Which URLs are valid; parser; empty vs invalid semantics |
| **Build / ops policy** | Which valid URLs become files on disk vs on-demand HTML |

---

## 2. Architecture & hosting (recap)

**Model.** Mostly static files (hubs, details, exports, hit filter pages). Three catch-all mounts answer on demand for valid **zero-hit** filter paths.

**Runtime.** Small Node process on the Infomaniak host (same origin as PocketBase). Caddy: serve static `dist/` first; for the three mount prefixes, forward to Node when no matching file exists (or use explicit `try_files` + `reverse_proxy` — see §2.4).

**Data at request time.** On-demand routes read the **same instance JSON snapshot shipped with the deploy**, never a live pipeline run. `buildInstant` for «heute» / «woche» comes from deploy metadata, not `Date.now()`.

**Deploy.** Atomic symlink switch must update **both** static files **and** the Node process data snapshot (reload or coordinated restart) so prerender and on-demand never disagree during a rollout.

**Out of scope here.** Filter chip generation from full taxonomy (still links to empty quartiers until geocoding); chip policy is a separate follow-up.

---

## 3. Prerender logic

### 3.1 Three delivery tiers

| Tier | URLs | Mechanism |
|------|------|-----------|
| **Prerendered** | Hubs, unfiltered type page 1, all detail pages, open exports, diagnosis, sitemap — plus **every filter combination with ≥ 1 hit**, including list page 2+ when `totalPages > 1` | Astro `getStaticPaths` → files under `dist/` |
| **On demand** | Syntactically valid filter paths with **0 hits** on that mount | Node SSR via `@astrojs/node`; same page components |
| **404** | Paths outside `/de/liste/`, `/de/karte/`, `/de/agenda/` catch-alls (handled by Caddy static + site 404); **invalid grammar** on those mounts (parser returns `null`) | Caddy static 404 or Node 404 using same parser |

Mixed hub (`/de/liste/` with no typ/kat/quartier/zeit) is never a filter URL — unchanged.

### 3.2 Enumeration algorithm (build)

Replace «emit every valid state» with «emit only states with hits (plus pagination)».

```text
for state in enumerateFilterStates(keys, quartierSlugs):
  hits = sort(applyFilter(entities, state, byId, { mount, buildInstant }))
  if hits.length === 0:
    continue   // on-demand only; do not call getStaticPaths
  emit page 1 path
  for n = 2 .. paginate(hits).totalPages:
    emit page n path
```

Apply separately per mount (`liste`, `karte`, `agenda`) because `applyFilter` and hit counts can differ (e.g. `zeit`, agenda occurrence window).

**Helper consolidation.** Introduce one function, e.g. `staticFilterPathsWithHits(entities, keys, quartierSlugs, mount)`, used by all three catch-alls. Remove duplicate loops in `filter/enumerate.ts`, `karte/enumerate.ts`, `agenda/enumerate.ts`.

**Complexity.** Build cost scales with **number of hit states** + detail pages, not full cross product. Zürich: expect on the order of hundreds to low thousands of filter files (depends on data), not ~54 000.

### 3.3 On-demand path (request)

For `[...pfad].astro` on each mount:

1. Set **`export const prerender = false`** (Astro 5: keep `output: "static"`; hybrid mode is expressed via per-route prerender — see §3.5).
2. At request: `parseFilterPath(segments)` → if `null`, return **404**.
3. Else: `applyFilter` → render same `ListeSeite` / `KarteSeite` / `AgendaSeite` as build.
4. If hits.length === 0: body **Keine Einträge.** (and map/agenda empty variants per 2.6/2.7); set **`noindex`** (§3.6).

No second template fork. Shared props builder if needed to avoid drift.

### 3.4 `buildInstant` on demand

- At **build**: write `state/build-meta.json` (or embed in deploy bundle) with `{ "buildInstant": "<ISO-8601>" }` from `resolveBuildInstant()`.
- At **SSR**: `resolveBuildInstant()` reads that file from the deployed instance dir / env `CHREISPLUS_BUILD_TIME`; **must not** default to wall clock in production.
- Ensures prerendered `/de/agenda/…/zeit/heute/` and on-demand empty `/de/liste/…/quartier/foo/` use the same «today» window until the next daily build.

Daily build remains mandatory (2.7 / product Abnahme).

### 3.5 Astro configuration

| Setting | Value |
|---------|--------|
| `output` | `"static"` |
| Adapter | `@astrojs/node` in **`standalone`** or **`middleware`** mode (pick one; standalone + Caddy reverse_proxy is the default recommendation) |
| Prerender | default `true`; **`prerender = false`** only on `de/liste/[...pfad].astro`, `de/karte/[...pfad].astro`, `de/agenda/[...pfad].astro` |
| CI | `beispiel-stadt`: may run Node in test for parity spot-check; primary proof remains Vitest + build time assertion for Zürich when enabled |

**Astro 5 deviation.** With `output: "static"` and `prerender = false` on the catch-alls, Astro does not emit hit filter HTML to `dist/client/` during the main build. A post-build **filter-prerender** step SSR-snapshots every hit path from the Node handler into `dist/client/` (see `core/web/src/integrations/filter-prerender.ts`). On-demand zero-hit URLs are never snapshotted.

**Invalid grammar.** Catch-alls return `Response(null, { status: 404 })` for parser failures. In standalone mode the Node adapter renders `404.astro` rather than Caddy’s static `404.html` — a known UX gap vs `Astro.rewrite("/404")`.

**Note (product spec).** Notion records that Astro 5 no longer documents a separate `output: "hybrid"` — prerender flags on routes replace it.

### 3.6 SEO & sitemap

| Case | `robots` / sitemap |
|------|---------------------|
| Prerendered, ≥ 1 hit | indexable; include in sitemap per existing **simple-facet** rules (2.5 §3.8, 2.6 §3.8, 2.7 §3.13) |
| On-demand, 0 hits | **`<meta name="robots" content="noindex">`** (or equivalent); **not** in sitemap |
| Prerendered 0-hit | Must not occur after this change |

Sitemap generation already skips 0-hit simple facets; no change to facet **shape** rules — only the set of existing HTML URLs shrinks.

### 3.7 Availability floor (Node down)

Prerender set **must** include at minimum:

- All hubs and type page 1
- All detail pages and exports
- **Every filter combination that had ≥ 1 hit at last build**

If Node is stopped, users still reach all «real» content; only valid empty filter URLs (e.g. rare quartier × category crosses) return 502/503 unless Caddy serves a friendly fallback. Product acceptance: hubs, types, details, exports, and **hit filters** stay up.

### 3.8 Secondary regulator — facet depth (if build &gt; 10 min)

If hit-only prerender still exceeds **10 minutes** (more orgs → more non-empty combos):

| Depth | Example | Policy |
|-------|---------|--------|
| **Always prerender** | Hubs, typ page 1, single-facet page 1 (one kategorie **or** one quartier **or** one zeit), all with hits | Matches sitemap «simple facet» intent |
| **On demand even with hits** | Multi-category (`food+meet`), category **and** quartier, list page 2+ of deep combos | Still valid URLs; SSR when Node up; optionally add to prerender later |

Implement as `prerenderMaxFacetDepth` or explicit allowlist derived from sitemap rules — **only if** Zürich hit-only build misses the 10‑minute budget. Do not implement depth limiting until measured.

### 3.9 Caddy routing (sketch)

Pseudo-config intent (not copy-paste production):

```caddyfile
handle /de/liste/* /de/karte/* /de/agenda/* {
  try_files {path} {path}/index.html @node
}
handle @node {
  reverse_proxy localhost:4321
}
handle {
  file_server
}
```

Requirements:

- Trailing slash → `index.html` for prerendered dirs (unchanged).
- Invalid paths under mounts reach Node so parser can 404 consistently.
- Security headers remain in Caddyfile (README).

### 3.10 Deploy bundle layout

Each release artifact contains:

| Path | Purpose |
|------|---------|
| `dist/` | Static HTML, assets, exports |
| `instance/` or symlink to `CHREISPLUS_INSTANCE` | JSON data snapshot used by Node |
| `state/build-meta.json` | Frozen `buildInstant` |
| Node process | Reads same `CHREISPLUS_INSTANCE` + `CHREISPLUS_BUILD_TIME` |

Atomic switch: new symlink → reload Node with new env/paths → verify health → retire old tree.

---

## 4. Testing & acceptance

Align with product **Abnahmekriterien**:

| Check | How |
|-------|-----|
| Zürich build &lt; 10 min | CI job or manual timed `astro build` with `CHREISPLUS_INSTANCE=instance-zuerich` |
| Identical HTML prerender vs SSR | Vitest or CI: pick N valid states (hit + empty); build prerender subset; request SSR; compare normalized HTML |
| Node down | Integration doc / smoke: hit filter URLs 200 from disk; empty valid URL fails gracefully |
| `noindex` on 0-hit SSR | Assert `<meta name="robots" content="noindex">` on on-demand empty sample |
| `buildInstant` parity | Frozen instant in test; prerender + SSR same «heute» window |

`beispiel-stadt` remains primary CI instance; Zürich timing gate is optional env flag to avoid blocking every PR.

---

## 5. Spec delta list

Use this checklist when amending block specs. **Product (Notion) wins** on meaning; this doc wins on emit policy until blocks are updated.

### 5.1 `2026-09-01-block2.5-filter-design.md`

| Location | Was | Neu |
|----------|-----|-----|
| §3.3 ¶ `getStaticPaths` | Emits page 1 for **every** valid combination **including 0 hits** | Emits only combinations with **≥ 1 hit**; page 2+ unchanged. Valid 0-hit URLs exist **on demand**, not as files. |
| §3.3 ¶ Empty combination | «page 1 exists» (file) | «page 1 **responds**» (SSR); **noindex**; not in sitemap |
| §3.8 | «HTML page still exists» for 0-hit simple facets | «URL still **responds** on demand»; sitemap rule unchanged |
| §9 acceptance | Build tests assume empty valid URL in `dist/` | Add SSR/on-demand test or `prerender=false` route test; optional `noindex` assertion |
| New §3.x | — | Cross-ref this doc; **Erreichbar ≠ indexierbar** |
| Header precedence | 2.5 narrowing «empty valid filters emit page 1» | Replace with «empty valid filters **respond** with page 1 semantics; emit policy defers to prerender-on-demand design» |

### 5.2 `2026-09-01-block2.6-kartenansicht-design.md`

| Location | Was | Neu |
|----------|-----|-----|
| §4.1 | Static paths for every 2.5 page-1 combo **including empty** | Same hit-only rule as liste; map mount uses `applyFilter` hit count |
| §3.8 sitemap | (already hit-only) | Explicit: map URLs in sitemap ⊆ prerendered map URLs |
| New | — | `prerender = false` on `de/karte/[...pfad].astro`; `@astrojs/node` |

### 5.3 `2026-09-01-block2.7-agendaansicht-design.md`

| Location | Was | Neu |
|----------|-----|-----|
| Static paths / enumerate | All valid agenda states (incl. empty) | Hit-only prerender; empty valid agenda filters on demand |
| §3.14 `buildInstant` | Build-time env | Also **published in deploy bundle** for SSR; on-demand must read it |
| §3.11 Stand | Visible on agenda pages | Applies to **on-demand** agenda pages too |
| §9 | — | SSR parity spot-check for agenda empty/hit pair |

### 5.4 `2026-08-28-block2.1-fundament-design.md`

| Location | Was | Neu |
|----------|-----|-----|
| Stack table | `output: "static"` only | `output: "static"` + **`@astrojs/node`**; selective `prerender = false` on filter catch-alls |
| Deployment | Caddy serves static | Caddy static **+** reverse_proxy to Node for three mount prefixes |
| CI | `astro build` only | Build artifact includes Node entry; optional smoke |

### 5.5 Root `README.md` → Deployment

| Add |
|-----|
| Node process for filter SSR; Caddy routes `/de/liste/*`, `/de/karte/*`, `/de/agenda/*` to Node when no static file |
| Atomic deploy includes Node reload + shared instance snapshot |
| `CHREISPLUS_BUILD_TIME` / `build-meta.json` contract |

### 5.6 Code (implementation pointers, not spec files)

| File | Change |
|------|--------|
| `core/web/src/lib/filter/enumerate.ts` | Skip 0-hit states in `staticFilterPaths`; shared mount parameter |
| `core/web/src/lib/karte/enumerate.ts` | Use shared helper; skip 0-hit |
| `core/web/src/lib/agenda/enumerate.ts` | Use shared helper; skip 0-hit |
| `core/web/src/pages/de/{liste,karte,agenda}/[...pfad].astro` | `prerender = false`; invalid → 404 not throw; empty → noindex |
| `core/web/astro.config.ts` | Add `@astrojs/node` adapter |
| `core/web/src/lib/zeit/build-instant.ts` | Read deploy meta in SSR |
| `core/web/test/build.test.ts` | Zürich timing optional; HTML parity tests |

### 5.7 Explicit non-changes

- Filter path grammar, chip navigation, `applyFilter` boolean logic
- Sitemap **simple-facet** inclusion rules (already hit-based)
- Block 4 mail stored filter strings (URLs unchanged)
- Detail pages, exports, hub — fully static
- «Keine Einträge.» copy and JSON-LD empty shape

---

## 6. Rollout order

1. **Spec amendments** (2.5 / 2.6 / 2.7 / 2.1 + README) — review this doc first.
2. **Hit-only `getStaticPaths`** — immediate Zürich build win without Node.
3. **`@astrojs/node` + prerender false + Caddy** — restore empty valid URLs.
4. **`build-meta.json` + SSR `buildInstant`** — time facet parity.
5. **`noindex` + CI parity spot-check** — SEO + Abnahme.
6. **Measure Zürich** — if &gt; 10 min, enable §3.8 facet-depth regulator.

---

## 7. Open questions

| # | Question | Default if silent |
|---|----------|-------------------|
| 1 | Node listen port / process manager (systemd vs Caddy only) | systemd unit on localhost:4321 |
| 2 | 502 page when Node down and user hits empty filter URL | Generic «vorübergehend nicht verfügbar»; hit pages unaffected |
| 3 | Pagefind (2.8) index scope | Index prerendered HTML only; on-demand empty excluded by design |

---

## Spec self-review

- [x] No TBD placeholders in required decisions
- [x] Consistent with Notion 2026-09-01 product edit
- [x] Scoped to delivery policy; filter semantics preserved
- [x] Rollout order separates «build win» from «SSR infrastructure»
- [x] Facet-depth regulator deferred until measurement
