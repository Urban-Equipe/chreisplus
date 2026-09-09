# Astro 7 Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `core/web` from Astro 5 to Astro 7 through independently green Astro 6 and Astro 7 boundaries without changing product behavior.

**Architecture:** Preserve the mostly-static Astro site with standalone Node rendering for selected routes. Upgrade Astro and `@astrojs/node` one major at a time, use the existing semantic build tests as the primary compatibility contract, and decide whether to retain `filter-prerender` from an Astro 7 build without that integration.

**Tech Stack:** Use the versions declared in `core/web/package.json`; Node 22.12+, npm, TypeScript, Vitest, Biome, Pagefind, Playwright/axe, and APCA. No Python implementation changes and no new packages.

## Global Constraints

- Upgrade Astro 5 → 6 and `@astrojs/node` 9 → 10 in one independently green commit.
- Upgrade Astro 6 → 7 and `@astrojs/node` 10 → 11 in a second independently green commit.
- Do not add product features, dependencies, a Node major upgrade, or unrelated refactors.
- Do not weaken, skip, or rewrite an existing assertion to make either upgrade pass.
- Preserve `output: "static"`, standalone Node output, i18n prefixing, trailing slashes, base behavior, SSR 404 behavior, and frozen build-time behavior.
- Preserve the sitemap URL set, exports, static hit-filter files, and a non-empty Pagefind index.
- Retain or remove `filter-prerender` only from the Astro 7 diagnostic build evidence described below.
- Exclude all unrelated tracked and untracked workspace changes from commits.
- Use Cursor coding models for implementation; reserve frontier models for tasks that specifically need review capability.

---

### Task 1: Add the missing Pagefind characterization and record the Astro 5 baseline

**Files:**
- Modify: `core/web/test/helpers/build-harness.ts:148-159`
- Modify: `core/web/test/build-diagnosis.test.ts:95-100`

**Interfaces:**
- Consumes: existing `build(instance): string` helper and Pagefind's build output
- Produces: `buildWithGermanSeriesFixture(): string`, allowing build tests to assert that Pagefind indexed pages

- [ ] **Step 1: Change the fixture build helper to return captured output**

Replace the helper with:

```typescript
export function buildWithGermanSeriesFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-agenda-"));
  try {
    cpSync(mini, dir, { recursive: true });
    cpSync(
      germanSeries,
      join(dir, "data", "aktivitaeten", "src-a", "ak_deutsche_reihe.json"),
    );
    return build(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
```

- [ ] **Step 2: Add a positive Pagefind assertion to the existing full-build test**

At the start of the `writes /de/ diagnosis HTML for the mini-instance` test, retain the
captured output:

```typescript
const buildOutput = buildWithGermanSeriesFixture();
expect(buildOutput).toMatch(/Indexed [1-9]\d* pages/);
```

This is a characterization assertion for existing behavior. It is expected to pass
under Astro 5 and protects the upgrade from silently producing an empty search index.

- [ ] **Step 3: Run the characterization test on Astro 5**

Run:

```bash
cd core/web
npm ci
npm test -- test/build-diagnosis.test.ts
```

Expected: PASS, with the captured build output matching `Indexed 5 pages` for the
current fixture. The known baseline build also reports 209 snapshotted hit-filter
pages.

- [ ] **Step 4: Record baseline generated-output inventories outside git**

Run:

```bash
cd core/web
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
node --input-type=module - <<'NODE'
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = "dist/client";
const files = readdirSync(root, { recursive: true, encoding: "utf8" })
  .map((name) => join(root, name))
  .filter((path) => statSync(path).isFile());
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((match) => match[1])
  .sort();
const exports = files
  .filter((path) => relative(root, path).startsWith("export/"))
  .map((path) => ({
    path: relative(root, path),
    sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
  }))
  .sort((a, b) => a.path.localeCompare(b.path));
const html = files
  .filter((path) => path.endsWith(".html"))
  .map((path) => relative(root, path))
  .sort();
writeFileSync(
  "/tmp/chreisplus-astro5-baseline.json",
  `${JSON.stringify({ urls, exports, html }, null, 2)}\n`,
);
NODE
```

Expected: `/tmp/chreisplus-astro5-baseline.json` contains non-empty `urls`,
`exports`, and `html` arrays. This file is diagnostic evidence only and is not added
to git.

---

### Task 2: Upgrade Astro 5 to Astro 6 and make the first boundary green

**Files:**
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json`
- Modify only if an observed Astro 6 failure requires it: affected files under `core/web/`
- Include from Task 1: `core/web/test/helpers/build-harness.ts`
- Include from Task 1: `core/web/test/build-diagnosis.test.ts`

**Interfaces:**
- Consumes: Astro 5 baseline inventory and the existing integration/page contracts
- Produces: a green Astro `^6.4.8` + `@astrojs/node` `^10.1.4` boundary

- [ ] **Step 1: Install the Astro 6 package pair**

Run:

```bash
cd core/web
npm install 'astro@^6.4.8' '@astrojs/node@^10.1.4'
```

Expected:

```json
"@astrojs/node": "^10.1.4",
"astro": "^6.4.8"
```

The lockfile must resolve Astro 6 and adapter 10. Do not run `npm audit fix`; audit
remediation is outside this framework-only slice.

- [ ] **Step 2: Verify the package pair and Node floor**

Run:

```bash
cd core/web
node --version
npm ls astro @astrojs/node
```

Expected: Node is at least `22.12.0`; the tree reports Astro `6.4.8` and
`@astrojs/node` `10.1.4` without peer-dependency errors.

- [ ] **Step 3: Run fast compatibility checks**

Run:

```bash
cd core/web
npm run lint
npm run typecheck
npm test -- test/build-meta.test.ts test/build-diagnosis.test.ts \
  test/build-liste.test.ts test/build-karte.test.ts test/agenda.test.ts
```

Expected: PASS. If Astro 6 reports a compatibility error, change only the code named
by that error. In particular:

- do not replace the documented `output: "static"` hybrid pattern
- do not change rest-param serialization unless a failing build proves its shape
  changed
- do not modify integrations merely because `astro:build:done` changed; these
  integrations do not consume the removed `routes` field

- [ ] **Step 4: Run the full Astro 6 web verification**

Run:

```bash
cd core/web
npm ci
npm run lint
npm test
npm run typecheck
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
npm run test:apca
```

Expected: every command exits 0; Pagefind reports a positive indexed-page count; hit
filter pages exist in `dist/client`.

- [ ] **Step 5: Run Playwright/axe against the Astro 6 standalone build**

The a11y inventory in `test/a11y/inventory.ts` includes three detail routes whose
entities exist only in `core/beispiel-stadt`, not in the mini-instance fixture. Rebuild
and preview with that instance so all inventory paths return HTTP 200.

Rebuild:

```bash
cd core/web
CHREISPLUS_INSTANCE="$PWD/../beispiel-stadt" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
```

In one terminal:

```bash
cd core/web
CHREISPLUS_INSTANCE="$PWD/../beispiel-stadt" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
HOST=127.0.0.1 PORT=4321 npm run preview:node
```

After `http://127.0.0.1:4321/de/` responds, run in another terminal:

```bash
cd core/web
A11Y_BASE_URL=http://127.0.0.1:4321 npm run test:a11y
```

Expected: all axe tests pass (29/29). Stop the preview process cleanly afterwards.

- [ ] **Step 6: Compare Astro 6 output with the Astro 5 baseline**

Run the inventory script from Task 1 again, changing only the output path to
`/tmp/chreisplus-astro6.json`, then run:

```bash
node --input-type=module - <<'NODE'
import { readFileSync } from "node:fs";
const before = JSON.parse(readFileSync("/tmp/chreisplus-astro5-baseline.json"));
const after = JSON.parse(readFileSync("/tmp/chreisplus-astro6.json"));
for (const key of ["urls", "exports", "html"]) {
  if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
    throw new Error(`Astro 6 changed ${key}`);
  }
}
console.log("Astro 6 output inventory matches Astro 5");
NODE
```

Expected: `Astro 6 output inventory matches Astro 5`. If export hashes differ,
inspect the exact files and accept a difference only when it is a verified
serialization-only framework change with unchanged parsed content; otherwise fix the
regression.

- [ ] **Step 7: Commit the independently green Astro 6 boundary**

Run:

```bash
git add \
  core/web/package.json \
  core/web/package-lock.json \
  core/web/test/helpers/build-harness.ts \
  core/web/test/build-diagnosis.test.ts
git add -u core/web
git diff --cached --check
git commit -m "build(web): upgrade Astro to 6"
```

Expected: one commit containing no unrelated files. Before committing, inspect the
staged path list and unstage any tracked `core/web` file not changed by this plan.

---

### Task 3: Upgrade Astro 6 to Astro 7 and verify compiler behavior

**Files:**
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json`
- Modify only if an observed Astro 7 failure requires it: affected `.astro`, config,
  integration, or test files under `core/web/`

**Interfaces:**
- Consumes: green Astro 6 boundary
- Produces: Astro `^7.3.2` + `@astrojs/node` `^11.1.5` with unchanged application
  contracts

- [ ] **Step 1: Install the Astro 7 package pair**

Run:

```bash
cd core/web
npm install 'astro@^7.3.2' '@astrojs/node@^11.1.5'
```

Expected:

```json
"@astrojs/node": "^11.1.5",
"astro": "^7.3.2"
```

- [ ] **Step 2: Verify the resolved pair**

Run:

```bash
cd core/web
npm ls astro @astrojs/node
npm run typecheck
```

Expected: Astro `7.3.2`, adapter `11.1.5`, no peer errors, and typecheck PASS.

- [ ] **Step 3: Run the focused compiler and build contracts**

Run:

```bash
cd core/web
npm test -- test/build-meta.test.ts test/build-diagnosis.test.ts \
  test/build-liste.test.ts test/build-karte.test.ts test/agenda.test.ts
```

Expected: PASS. If the Rust compiler reports unclosed or invalid markup, first add a
focused regression assertion to the existing component/page test, verify it fails for
the reported defect, then fix the markup. If inline spacing changes, add explicit
`{" "}` only at the demonstrated boundary. Do not set `compressHTML: true` globally
unless multiple confirmed regressions make targeted correction less accurate.

- [ ] **Step 4: Build Astro 7 with the workaround present**

Run:

```bash
cd core/web
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
```

Expected: build PASS; Pagefind reports a positive count; the log reports
`Prerendered ... hit filter pages`; representative files exist:

```bash
test -f dist/client/de/liste/treffpunkt/index.html
test -f dist/client/de/karte/treffpunkt/index.html
test -f dist/client/de/agenda/zeit/heute/index.html
```

---

### Task 4: Decide `filter-prerender` from an Astro 7 diagnostic build

**Files:**
- Temporarily modify and restore: `core/web/astro.config.ts`
- Conditional delete: `core/web/src/integrations/filter-prerender.ts`
- Conditional delete: `core/web/scripts/prerender-filter-hits.mjs`
- Conditional modify: `core/web/src/integrations/build-meta.ts`
- Conditional modify: `core/web/test/build-meta.test.ts`
- Conditional modify: tests whose sole subject is the snapshot workaround

**Interfaces:**
- Consumes: Astro 7 build and current filter-path enumeration
- Produces: measured retain/remove decision while preserving `dist/schemas` and all
  hit-filter files

- [ ] **Step 1: Temporarily remove only the filter-prerender registration**

In `core/web/astro.config.ts`, temporarily remove:

```typescript
import { filterPrerender } from "./src/integrations/filter-prerender";
```

and change:

```typescript
integrations: [offeneExporte(), detailSeo(), buildMeta()],
```

Do not commit this diagnostic edit.

- [ ] **Step 2: Run the diagnostic Astro-only build**

Run:

```bash
cd core/web
node --input-type=module -e \
  'import { rmSync } from "node:fs"; rmSync("dist", { recursive: true, force: true })'
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build:astro
```

Expected under the documented route model: the build succeeds, the Node handler is
present, but at least one required hit-filter file is absent.

- [ ] **Step 3: Check all three mounts and SSR semantics**

Run:

```bash
cd core/web
for path in \
  dist/client/de/liste/treffpunkt/index.html \
  dist/client/de/karte/treffpunkt/index.html \
  dist/client/de/agenda/zeit/heute/index.html
do
  if test -f "$path"; then
    printf 'present %s\n' "$path"
  else
    printf 'absent  %s\n' "$path"
  fi
done
```

Start `npm run preview:node` with the same instance and build time, and set
`CHREISPLUS_SCHEMAS="$PWD/../schemas"` because the disabled integration did not copy
schemas into this diagnostic `dist/`. Confirm one valid empty filter returns 200 with
`Keine Einträge.` and `noindex`, and an invalid filter returns 404 using the existing
SSR tests or equivalent `curl` requests.

- [ ] **Step 4A: Retain path — restore the integration when any hit file is absent**

Restore the exact import and integration entry:

```typescript
import { filterPrerender } from "./src/integrations/filter-prerender";
```

```typescript
integrations: [offeneExporte(), detailSeo(), buildMeta(), filterPrerender()],
```

Run:

```bash
cd core/web
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
```

Expected: all representative hit files return and `dist/schemas` exists. Do not
delete or rewrite workaround tests.

- [ ] **Step 4B: Removal path — execute only if all hit files exist without the integration**

If and only if the diagnostic build generated every required hit file:

1. Delete `src/integrations/filter-prerender.ts` and
   `scripts/prerender-filter-hits.mjs`.
2. Keep the config without `filterPrerender()`.
3. Move schema shipping into `build-meta.ts` by adding imports:

```typescript
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { requireSchemasDir, resolveInstanceDir } from "../lib/paths";
```

4. Add before build-meta generation inside `astro:build:done`:

```typescript
const webRoot = fileURLToPath(new URL("../..", import.meta.url));
cpSync(requireSchemasDir(), join(webRoot, "dist", "schemas"), {
  recursive: true,
});
```

5. Delete only tests that directly assert the removed manifest/snapshot mechanism.
   Keep `ships JSON schemas into dist/schemas during build` unchanged.

Run the focused build tests and require all hit files plus `dist/schemas`.

- [ ] **Step 5: Record the evidence in the final documentation**

Record the observed Astro 7 result, including the three representative paths and the
retain/remove decision, in the Prerender specification and `core/web/README.md` as
described in Task 5.

---

### Task 5: Update framework and handover documentation

**Files:**
- Modify: `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md`
- Modify: `core/web/README.md`
- Create: `docs/superpowers/handovers/TEMPLATE.md`
- Already modified: `docs/superpowers/specs/2026-09-09-astro-7-upgrade-design.md`

**Interfaces:**
- Consumes: measured Astro 7 filter-prerender decision
- Produces: current operational documentation and reusable handover rules

- [ ] **Step 1: Replace version-specific Prerender wording with measured Astro 7 behavior**

If the workaround remains required, replace the `Astro 5 deviation` paragraph with:

```markdown
**Astro 7 build behavior (verified 2026-09-09).** With `output: "static"` and
`prerender = false` on the catch-alls, Astro does not emit hit-filter HTML to
`dist/client/` during the main build. A post-build **filter-prerender** step
SSR-snapshots every hit path from the Node handler into `dist/client/`. On-demand
zero-hit URLs are never snapshotted.
```

If the workaround was proven unnecessary, replace it with the measured normal-build
behavior and name the removed integration and script.

- [ ] **Step 2: Update the web README to the final Astro 7 behavior**

In `core/web/README.md`, replace the `Astro 5 + hit-only` label with
`Astro 7 + hit-only` and describe the measured retain/remove outcome. Keep the
documented `dist/schemas` contract regardless of that outcome.

- [ ] **Step 3: Create the reusable Handover template**

Create `docs/superpowers/handovers/TEMPLATE.md` with:

```markdown
# Handover — <slice>

Paste this into a new Cursor chat on repo `<owner>/<repo>`, branch `<branch>`.

## Required working method

- Invoke Superpowers and follow brainstorm → spec → plan before implementation.
- Use Graphify to establish codebase context.
- Use Impeccable for frontend and UI work within that skill's scope.
- Use Cursor coding models for implementation and code writing. Use frontier models
  only when a task specifically requires their additional review capability,
  especially for code or security review.
- Verify version, hosting, and service facts at writing time against primary sources
  such as the package registry, official documentation, and repository
  configuration. Never rely on recollection.
- In implementation plans, reference the active dependency manifest (for the web
  stack, `core/web/package.json`) instead of copying a framework major into the
  Tech Stack line.

## Goal

<State the single deliverable and why it is needed.>

## In scope

- <Required change>

## Out of scope

- <Explicit non-change>

## Verified facts

- <Fact, source, and verification date>

## Acceptance

1. <Observable result>

## Open questions

- <Only decisions that remain genuinely open>
```

- [ ] **Step 4: Check documentation for stale active-version claims**

Run:

```bash
rg -n 'Astro 5|Astro 6' core/web/README.md \
  docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md \
  docs/superpowers/specs/2026-09-09-astro-7-upgrade-design.md \
  docs/superpowers/handovers/TEMPLATE.md
```

Expected: matches in the upgrade spec describe historical boundaries; active
operational documentation no longer claims the current runtime is Astro 5 or 6.
Historical plans and handovers are intentionally unchanged.

---

### Task 6: Run final Astro 7 acceptance and commit the second boundary

**Files:**
- Verify all files changed since the Astro 6 commit

**Interfaces:**
- Consumes: final Astro 7 code and documentation
- Produces: independently green Astro 7 commit ready for CI

- [ ] **Step 1: Run the complete clean web suite**

Run:

```bash
cd core/web
npm ci
npm run lint
npm test
npm run typecheck
CHREISPLUS_INSTANCE="$PWD/test/fixtures/mini-instance" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
npm run test:apca
```

Expected: every command exits 0 with no newly introduced warning. Existing baseline
warnings are recorded but are not expanded into unrelated cleanup.

- [ ] **Step 2: Compare final output inventory with Astro 5**

Generate `/tmp/chreisplus-astro7.json` with the Task 1 inventory script and run the
Task 2 comparison against `/tmp/chreisplus-astro5-baseline.json`.

Expected: sitemap URLs, export files/content, and HTML path inventory match. If the
approved filter-prerender removal legitimately changes internal files, compare the
public HTML URL set rather than deleted internal manifest paths.

- [ ] **Step 3: Run standalone SSR and Playwright/axe**

Start the standalone handler as in Task 2, then run:

```bash
cd core/web
A11Y_BASE_URL=http://127.0.0.1:4321 npm run test:a11y
```

Expected: PASS. Also verify through the browser:

- `/de/`
- one detail page
- one list hit-filter page
- one map hit-filter page
- one agenda filter page
- one valid empty on-demand filter
- the 404 page

Inspect inline text boundaries for missing spaces and the console for runtime errors.

- [ ] **Step 4: Run the repository end-to-end equivalent of CI**

Run:

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web
CHREISPLUS_BEISPIEL_BUILD="$PWD/../beispiel-stadt" npm test
CHREISPLUS_INSTANCE="$PWD/../beispiel-stadt" \
CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" \
npm run build
```

Expected: pipeline command, beispiel-stadt tests, and production build all PASS.

- [ ] **Step 5: Review the staged boundary**

Run:

```bash
git status --short
git diff --check
git diff --stat
git diff -- core/web/package.json core/web/astro.config.ts
```

Expected: only Astro 7 dependency/lockfile changes, evidence-required compatibility
changes, final docs, and the new Handover template are included. Unrelated existing
files remain unstaged.

- [ ] **Step 6: Commit the Astro 7 boundary**

Run:

```bash
git add \
  core/web/package.json \
  core/web/package-lock.json \
  core/web/README.md \
  docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md \
  docs/superpowers/specs/2026-09-09-astro-7-upgrade-design.md \
  docs/superpowers/handovers/TEMPLATE.md
git add -u core/web
git diff --cached --check
git commit -m "build(web): upgrade Astro to 7"
```

Expected: one independently green Astro 7 commit. Include or omit
filter-prerender files according to Task 4 evidence. Before committing, inspect the
staged path list and unstage any tracked `core/web` file not changed by this plan.

- [ ] **Step 7: Report CI handoff**

Report both implementation commit hashes and the complete local verification results.
Do not claim remote CI is green until the commits have been pushed and GitHub Actions
has completed; pushing or opening a PR requires explicit user authorization if it was
not already requested.
