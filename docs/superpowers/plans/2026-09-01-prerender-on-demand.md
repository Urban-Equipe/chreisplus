# Prerender-Menge & On-Demand-Fallback — Retroactive Correction Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retroactively align Blocks 2.5–2.7 (and 2.8 constraints) with the product decision in Notion and `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md`: prerender only filter URLs with hits; serve valid zero-hit filter URLs on demand via Node; keep «Keine Einträge.» and URL grammar unchanged.

**Architecture:** Phase A changes `getStaticPaths` only (hit-only enumeration) — immediate Zürich build relief without infra. Phase B adds `@astrojs/node`, `prerender = false` on the three catch-alls, `build-meta.json`, `noindex` on empty SSR, and Caddy/README deploy docs. One shared `staticFilterPathsWithHits(mount)` replaces three duplicate enumerate loops.

**Tech Stack:** Node 22, npm, Astro 5.18+, `@astrojs/node`, TypeScript, Vitest. No Python changes.

## Global Constraints

- Design spec: `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md`
- Product: [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Prerender-Menge und On-Demand-Fallback*
- Do not change filter path grammar, `applyFilter` boolean logic, chip navigation, or Block 4 filter string format
- Do not import or hardcode `instance-zuerich/` in `core/web/` or `core/src/chreisplus/`
- `CHREISPLUS_BUILD_TIME` / deploy `buildInstant` must drive «heute»/«woche» in **both** prerender and SSR — never production `Date.now()`
- Valid zero-hit URLs: body **Keine Einträge.**, **`noindex`**, not in sitemap
- CI proof instance: `core/beispiel-stadt`; Zürich timing gate via optional env only
- Tests never hit the network; do not commit `dist/`, `node_modules/`, generated instance data
- Commits: user-requested only; do not include `.cursor/`

## Current state (why retroactive)

| Area | Today (wrong vs product) |
|------|---------------------------|
| `filter/enumerate.ts` | Emits **every** valid state incl. 0 hits + pagination |
| `karte/enumerate.ts` | Emits **every** state without hit check |
| `agenda/enumerate.ts` | Emits **every** state without hit check |
| `[...pfad].astro` ×3 | Full static only; invalid path `throw`s |
| `astro.config.ts` | `output: "static"`, no adapter |
| `build.test.ts` | Asserts empty filter HTML **exists on disk** |
| `filter.test.ts` | `staticAgendaFilterPaths` expects 31 paths (all states) |
| Block specs 2.5–2.7 | Still say «emit every valid combo incl. 0 hits» |
| Pagefind (2.8) | Not in repo yet; handover warns against indexing all filter shells |

## File map

| Path | Change |
|------|--------|
| `core/web/src/lib/filter/enumerate.ts` | Hit-only paths; optional `mount`; consolidate |
| `core/web/src/lib/karte/enumerate.ts` | Delegate to shared helper |
| `core/web/src/lib/agenda/enumerate.ts` | Delegate to shared helper |
| `core/web/src/pages/de/liste/[...pfad].astro` | `prerender=false`; Astro 404; pass empty flag |
| `core/web/src/pages/de/karte/[...pfad].astro` | same |
| `core/web/src/pages/de/agenda/[...pfad].astro` | same |
| `core/web/src/components/DetailHead.astro` | Optional `noindex` prop |
| `core/web/src/components/ListeSeite.astro` | `noindex` when 0 hits |
| `core/web/src/components/KarteSeite.astro` | same |
| `core/web/src/components/AgendaSeite.astro` | same |
| `core/web/src/lib/zeit/build-instant.ts` | Read `state/build-meta.json` in SSR |
| `core/web/src/integrations/build-meta.ts` | **Create** — write meta at build |
| `core/web/astro.config.ts` | `@astrojs/node` adapter |
| `core/web/package.json` | Add `@astrojs/node` |
| `core/web/test/filter.test.ts` | Hit-only path counts |
| `core/web/test/build.test.ts` | No empty files in dist; SSR parity hook |
| `docs/superpowers/specs/2026-09-01-block2.5-filter-design.md` | Emit-policy delta |
| `docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` | same |
| `docs/superpowers/specs/2026-09-01-block2.7-agendaansicht-design.md` | same |
| `docs/superpowers/specs/2026-08-28-block2.1-fundament-design.md` | Node + Caddy |
| `README.md` | Deployment section |
| `core/web/README.md` | Dev/preview with Node |

---

## Phase A — Hit-only prerender (no Node yet)

Delivers: Zürich `astro build` scales with hit count; empty valid URLs **temporarily 404** from static hosting until Phase B.

### Task 1: Spec amendments (emit policy)

**Files:**
- Modify: `docs/superpowers/specs/2026-09-01-block2.5-filter-design.md` §3.3, §3.8, §9, header precedence
- Modify: `docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` §4.1
- Modify: `docs/superpowers/specs/2026-09-01-block2.7-agendaansicht-design.md` static-path + §3.14
- Modify: `docs/superpowers/specs/2026-08-28-block2.1-fundament-design.md` stack + deployment

**Interfaces:**
- Produces: Updated specs cross-ref `2026-09-01-prerender-on-demand-design.md`

- [ ] **Step 1:** Apply deltas from design doc §5 verbatim (replace «every valid combo incl. 0 hits» with hit-only prerender + on-demand respond)
- [ ] **Step 2:** Add one line to each block spec header: «Emit policy: `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md` wins over prior 2.x narrowing on static path enumeration.»

---

### Task 2: Shared hit-only path enumeration

**Files:**
- Modify: `core/web/src/lib/filter/enumerate.ts`
- Modify: `core/web/src/lib/karte/enumerate.ts`
- Modify: `core/web/src/lib/agenda/enumerate.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `enumerateFilterStates`, `applyFilter`, `sortByTitelDe`, `paginate`, `serializeFilterPath`, `resolveBuildInstant`
- Produces:
  ```typescript
  type FilterMount = "liste" | "karte" | "agenda";

  export function staticFilterPathsWithHits(
    entities: JoinedEntity[],
    keys: string[],
    quartierSlugs: string[],
    mount: FilterMount,
  ): { params: { pfad: string } }[];

  // thin wrappers (keep exports for tests):
  export function staticFilterPaths(...) // mount "liste"
  export function staticMapFilterPaths(...) // mount "karte"
  export function staticAgendaFilterPaths(...) // mount "agenda"
  ```

- [ ] **Step 1: Write failing tests**

Add to `core/web/test/filter.test.ts`:

```typescript
describe("staticFilterPathsWithHits", () => {
  it("skips zero-hit states but keeps hit states and pagination", () => {
    const park = entity({ id: "tp_park", entitaet: "treffpunkt", kategorien: ["meet"] });
    const paths = staticFilterPathsWithHits([park], ["food", "meet"], ["testquartier"], "liste");
    const pfads = paths.map((p) => p.params.pfad);
    expect(pfads).toContain("treffpunkt/kategorie/meet");
    expect(pfads).not.toContain("treffpunkt/kategorie/food");
    expect(pfads).not.toContain("treffpunkt/quartier/testquartier");
  });
});
```

Update `staticAgendaFilterPaths` test: expect **fewer** than 31 paths when most zeit/typ combos empty for one activity.

- [ ] **Step 2: Run tests — expect FAIL**

Run: `cd core/web && npm test -- filter.test.ts -t "staticFilterPathsWithHits|staticAgendaFilterPaths"`

- [ ] **Step 3: Implement**

In `enumerate.ts`, replace body of path emitters:

```typescript
export function staticFilterPathsWithHits(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
  mount: FilterMount,
): { params: { pfad: string } }[] {
  const byId = indexById(entities);
  const buildInstant = resolveBuildInstant();
  const paths: { params: { pfad: string } }[] = [];
  for (const state of enumerateFilterStates(keys, quartierSlugs)) {
    const hits = sortByTitelDe(
      applyFilter(entities, state, byId, { mount, buildInstant }),
    );
    if (hits.length === 0) continue;
    const { totalPages } = paginate(hits, PAGE_SIZE, 1);
    paths.push({ params: { pfad: serializeFilterPath(state).join("/") } });
    for (let n = 2; n <= totalPages; n += 1) {
      paths.push({
        params: { pfad: serializeFilterPath({ ...state, page: n }).join("/") },
      });
    }
  }
  return paths;
}
```

`karte/enumerate.ts` and `agenda/enumerate.ts` become one-liner delegates (remove duplicate loops).

- [ ] **Step 4: Run tests — expect PASS**

Run: `cd core/web && npm test -- filter.test.ts karte.test.ts`

- [ ] **Step 5: Verify mini build**

Run: `cd core/web && CHREISPLUS_INSTANCE=../fixtures/mini-instance npm run build` (or beispiel-stadt if fixture path differs)

---

### Task 3: Update build tests for hit-only dist

**Files:**
- Modify: `core/web/test/build.test.ts`

**Interfaces:**
- Consumes: hit-only enumeration from Task 2

- [ ] **Step 1: Change assertions**

Replace expectations that read empty filter files from `dist/`:

```typescript
// BEFORE: expect file exists + Keine Einträge
expect(existsSync(join(webRoot, "dist/de/liste/treffpunkt/kategorie/food/index.html"))).toBe(true);

// AFTER: zero-hit URL not prerendered
expect(existsSync(join(webRoot, "dist/de/liste/treffpunkt/kategorie/food/index.html"))).toBe(false);
// Keep hit URLs:
expect(existsSync(join(webRoot, "dist/de/liste/treffpunkt/kategorie/meet/index.html"))).toBe(true);
expect(existsSync(join(webRoot, "dist/de/liste/quartier/testquartier/index.html"))).toBe(true);
```

Adjust map/agenda empty-path checks similarly if present.

- [ ] **Step 2: Run build test**

Run: `cd core/web && CHREISPLUS_BEISPIEL_BUILD=1 npm test -- build.test.ts`

- [ ] **Step 3: Optional Zürich path count smoke** (manual / CI flag)

Document command (do not gate CI yet):

```bash
CHREISPLUS_INSTANCE=/path/to/instance-zuerich npm run build
# Expect completion << previous 30–60+ min attempt; count dist/de/liste/**/*.html
```

---

## Phase B — On-demand SSR (restore empty valid URLs)

Delivers: Product acceptance — valid zero-hit URLs respond; Node down degrades gracefully.

### Task 4: `@astrojs/node` adapter

**Files:**
- Modify: `core/web/package.json`
- Modify: `core/web/astro.config.ts`

- [ ] **Step 1: Install adapter**

```bash
cd core/web && npm install @astrojs/node
```

- [ ] **Step 2: Configure**

```typescript
import node from "@astrojs/node";

export default defineConfig({
  // ...existing...
  output: "static",
  adapter: node({ mode: "standalone" }),
});
```

Keep all non-catch-all routes default-prerendered.

- [ ] **Step 3: Add scripts**

```json
"preview:node": "node ./dist/server/entry.mjs"
```

- [ ] **Step 4: Smoke**

Run: `cd core/web && CHREISPLUS_INSTANCE=../beispiel-stadt npm run build && npm run preview:node`

---

### Task 5: Catch-all routes — prerender false + 404

**Files:**
- Modify: `core/web/src/pages/de/liste/[...pfad].astro`
- Modify: `core/web/src/pages/de/karte/[...pfad].astro`
- Modify: `core/web/src/pages/de/agenda/[...pfad].astro`

- [ ] **Step 1: Add prerender flag and fix invalid handling**

```astro
export const prerender = false;

// ...
const state = parseFilterPath(segments, allowedKeys, quartierSlugs);
if (state === null) {
  return Astro.rewrite("/404");
  // or: return new Response(null, { status: 404 });
}
```

Use the Astro 5 pattern that matches repo conventions after verifying in docs (prefer `Astro.rewrite` to custom 404 page if configured).

- [ ] **Step 2: Manual smoke**

With Node preview: request `/de/liste/treffpunkt/kategorie/food/` → 200 + «Keine Einträge.»; garbage path → 404.

---

### Task 6: `noindex` on zero-hit pages

**Files:**
- Modify: `core/web/src/components/DetailHead.astro`
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Modify: `core/web/src/components/AgendaSeite.astro`
- Test: `core/web/test/filter.test.ts` or new `ssr.test.ts`

**Interfaces:**
- Produces: `DetailHead` optional `noindex?: boolean`

- [ ] **Step 1: Extend DetailHead**

```astro
interface Props {
  // ...
  noindex?: boolean;
}
{noindex && <meta name="robots" content="noindex" />}
```

- [ ] **Step 2: Pass from page components**

```typescript
const noindex = filtered.length === 0;
```

- [ ] **Step 3: Test**

Unit test helper or SSR integration: empty filter render includes `noindex`.

---

### Task 7: `build-meta.json` + SSR `buildInstant`

**Files:**
- Create: `core/web/src/integrations/build-meta.ts`
- Modify: `core/web/astro.config.ts` (register integration)
- Modify: `core/web/src/lib/zeit/build-instant.ts`
- Test: `core/web/test/agenda.test.ts` or `filter.test.ts`

- [ ] **Step 1: Integration writes meta at build end**

```typescript
// astro:build:done
writeFileSync(
  join(outDir, "../instance-meta/build-meta.json"), // or under instance dir — pick one path and document
  JSON.stringify({ buildInstant: resolveBuildInstant().toISOString() }),
);
```

Also write beside deploy bundle / set env for Node process: `CHREISPLUS_BUILD_TIME`.

- [ ] **Step 2: `resolveBuildInstant` reads file when env unset**

```typescript
const metaPath = join(resolveInstanceDir(...), "state/build-meta.json");
if (existsSync(metaPath)) { /* parse buildInstant */ }
```

Order: env `CHREISPLUS_BUILD_TIME` > `build-meta.json` > cached now (dev only).

- [ ] **Step 3: Test frozen instant parity**

Extend existing agenda tests with meta file fixture.

---

### Task 8: CI parity spot-check (prerender vs SSR)

**Files:**
- Create: `core/web/test/ssr-parity.test.ts` (or extend `build.test.ts`)
- Modify: `.github/workflows/ci.yml` if needed

- [ ] **Step 1: Pick 2–3 URLs from beispiel-stadt**

One hit path, one empty valid path, one invalid path.

- [ ] **Step 2: Compare normalized HTML**

After build + Node fetch, strip whitespace; assert hit path disk HTML === SSR HTML; empty has `noindex` + «Keine Einträge.»

- [ ] **Step 3: Wire optional CI job step** (only if Node preview in CI is acceptable; else document manual Abnahme)

---

### Task 9: Deployment docs + Caddy sketch

**Files:**
- Modify: `README.md` → Deployment
- Modify: `core/web/README.md`
- Create: `docs/deploy/caddy-node.example.caddyfile` (optional)

- [ ] **Step 1: Document Node process, atomic switch, env vars**
- [ ] **Step 2: Caddy `try_files` + `reverse_proxy` for three mounts**
- [ ] **Step 3: Note Phase A temporary gap** (empty URLs 404 on static-only preview until Node live)

---

## Phase C — 2.8 Pagefind alignment (when built)

Pagefind is **not in the repo yet**. When implementing 2.8, **do not** index all prerendered filter shells.

- [ ] **Step 1:** Spec 2.8 (when written): index **detail pages + hubs**; exclude on-demand-only URLs by construction
- [ ] **Step 2:** Pagefind CLI runs post-`astro build` on `dist/` — empty filters absent from disk + `noindex` on SSR empties
- [ ] **Step 3:** Cross-ref `2026-09-01-prerender-on-demand-design.md` §7 open question 3

No code in this plan until 2.8 spec exists.

---

## Phase D — Facet-depth regulator (deferred)

Implement **only if** Zürich hit-only build still exceeds **10 minutes** (product threshold).

- [ ] **Step 1:** Measure Zürich build after Phase A
- [ ] **Step 2:** If &gt; 10 min, add `prerenderMaxFacetDepth` aligned with sitemap simple-facet rules (design §3.8)
- [ ] **Step 3:** Document in block specs; extend tests

**Do not start Phase D in the same PR as Phase A/B unless measurement proves necessary.**

---

## Verification checklist (Abnahme)

| Criterion | Phase |
|-----------|-------|
| Zürich build &lt; 10 min | A (hit-only); re-measure after B |
| Empty valid URL: «Keine Einträge.» + `noindex` | B |
| Hit filter URL on disk when Node stopped | A/B |
| Identical HTML prerender vs SSR (CI spot-check) | B |
| Sitemap unchanged (hit simple facets only) | A |
| Daily build + `buildInstant` parity | B |
| Block specs match emit policy | Task 1 |

Run before claiming done:

```bash
cd core/web && npm test && npm run typecheck
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web && CHREISPLUS_BEISPIEL_BUILD=1 npm test -- build.test.ts
```

---

## Spec self-review (plan vs design)

- [x] Task 1 covers spec deltas §5.1–5.5
- [x] Hit-only enumeration §3.2 → Tasks 2–3
- [x] On-demand §3.3 → Tasks 4–5
- [x] buildInstant §3.4 → Task 7
- [x] noindex §3.6 → Task 6
- [x] CI parity §4 → Task 8
- [x] Caddy §3.9 → Task 9
- [x] 2.8 Pagefind → Phase C
- [x] Facet-depth §3.8 → Phase D deferred
- [x] No placeholder steps

## Execution order summary

```
Task 1 (specs)
  → Task 2 (hit-only code)
  → Task 3 (build tests)     ← ship Phase A alone if Node infra not ready
  → Tasks 4–9 (SSR infra)    ← Phase B
  → Phase C when 2.8 starts
  → Phase D only if measured
```
