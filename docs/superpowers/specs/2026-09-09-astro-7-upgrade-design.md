# chreisplus — Astro 5 → 7 Upgrade

Date: 2026-09-09  
Status: draft for review  
Source handover: `docs/superpowers/handovers/2026-09-09-astro-upgrade.md`

## 1. Goal and scope

Upgrade `core/web` from Astro 5 to Astro 7 without changing product behavior. The
upgrade proceeds one major at a time so each framework boundary remains independently
testable and bisectable.

In scope:

- Astro and the official Node adapter
- compatibility fixes required by Astro 6 or 7
- verification of static, on-demand, i18n, Pagefind, sitemap, export, accessibility,
  and contrast behavior
- removal of the Astro 5 filter-prerender workaround only if an Astro 7 build proves
  it unnecessary
- repository guidance that prevents stale framework and hosting assumptions

Out of scope:

- product features or new runtime dependencies
- Node major changes
- Python pipeline changes unless an existing end-to-end test exposes an upgrade
  regression at the web boundary
- PocketBase, Caddy, deployment architecture, or unrelated refactoring
- weakening, skipping, or deleting tests to obtain a green run

## 2. Verified framework constraints

Facts were checked on 2026-09-09 against the npm registry and official Astro
documentation:

- Astro `7.3.2` requires Node `>=22.12.0` and npm `>=9.6.5`.
- Astro `6.4.8` uses `@astrojs/node` `10.1.4`, whose Astro peer range is `^6.3.0`.
- Astro `7.3.2` uses `@astrojs/node` `11.1.5`, whose Astro peer range is `^7.2.1`.
- The repository and CI target Node 22; the local development runtime is newer than
  the minimum.
- The documented mostly-static pattern remains an adapter plus default static output
  and `export const prerender = false` on individual on-demand routes.

Relevant migration-guide changes:

- Astro 6 moves to Node 22, Vite 7, the Vite Environment API, and Zod 4. It removes
  deprecated Integration API fields including `routes` on `astro:build:done`.
- The chreisplus integrations use `astro:build:done`, but do not consume its removed
  `routes` field. No project code imports Astro's Zod or content APIs.
- Astro 7 moves to Vite 8, enables the stricter Rust compiler, reserves
  `src/fetch.ts`, changes default HTML whitespace handling to `compressHTML: "jsx"`,
  and changes the default Markdown processor.
- chreisplus has no `src/fetch.ts`, Markdown pipeline configuration, content
  collections, or experimental Astro flags.

Authoritative references:

- https://docs.astro.build/en/guides/upgrade-to/v6/
- https://docs.astro.build/en/guides/upgrade-to/v7/
- https://docs.astro.build/en/guides/on-demand-rendering/

## 3. Upgrade architecture

### 3.1 Astro 6 boundary

Update only these framework packages:

- `astro`: `^5.18.2` → `^6.4.8`
- `@astrojs/node`: `^9.5.5` → `^10.1.4`

Commit the dependency and lockfile update together with only compatibility corrections
needed for Astro 6. Before committing, run the complete web verification suite in
section 6.

### 3.2 Astro 7 boundary

Starting from the verified Astro 6 commit, update:

- `astro`: `^6.4.8` → `^7.3.2`
- `@astrojs/node`: `^10.1.4` → `^11.1.5`

Keep Astro 7 defaults initially. Do not set `compressHTML: true` preemptively. Fix
invalid markup or missing explicit inline whitespace only when a build, test, or
browser check demonstrates a regression. Commit the dependency and lockfile update,
required compatibility corrections, final documentation, and the measured
filter-prerender decision together.

Transitive Vite 7 and Vite 8 changes come through Astro. No direct Vite dependency or
new package is introduced.

## 4. Rendering and build-output invariants

The deployed architecture remains:

- `output: "static"`
- `@astrojs/node` in standalone mode
- static files under `dist/client`
- Node handler under `dist/server`
- `trailingSlash: "always"`
- `prefixDefaultLocale: true`
- deployment base `/`, with existing configurable test coverage for prefixed bases
- `prerender = false` only where routes are intentionally rendered on demand

Rest parameters remain defensively normalized from `string | string[]`. Existing
filter grammar, 404 behavior, `noindex` behavior, and SSR use of the frozen build time
must not change.

The following generated outputs remain semantically equivalent to the Astro 5
baseline:

- sitemap URL set
- `robots.txt`
- files and content under `export/`
- static URL layout under `dist/client`
- all hit filter pages for list, map, and agenda
- a Pagefind index containing at least one indexed detail page

Astro 7 may serialize CSS or HTML differently without changing semantics. Byte-level
comparison is required only where existing tests already define byte-level output;
otherwise compare URLs, files, parsed data, and user-visible behavior.

## 5. Filter-prerender decision

The official Astro 7 rendering model still describes a route as either prerendered or
on demand, so the workaround is expected to remain necessary. The decision must
nevertheless come from a build:

1. Complete a green Astro 7 build with the existing integration.
2. Locally disable `filterPrerender()` for a diagnostic build.
3. Check representative hit paths under `/de/liste/`, `/de/karte/`, and
   `/de/agenda/` for generated `dist/client/.../index.html` files.
4. Confirm that a valid empty filter remains reachable through the Node handler and
   invalid grammar remains a 404.
5. Restore the integration before proceeding unless the normal Astro build generated
   all required hit files.

If any required hit file is absent, keep `filter-prerender.ts`,
`prerender-filter-hits.mjs`, their configuration, and their tests unchanged.

If Astro 7 generates all required files without the workaround:

- remove the filter-prerender integration, script, manifest, and tests that exist only
  for SSR snapshotting
- preserve the independent requirement to copy JSON schemas into `dist/schemas` by
  moving that operation into `build-meta.ts`
- keep the existing schema-shipping build test
- amend the prerender design and `core/web/README.md` with the measured reason for
  removal

## 6. Verification

Run the following for both the Astro 6 and Astro 7 boundaries:

1. `npm ci`
2. `npm run lint`
3. `npm test`
4. `npm run typecheck`
5. `npm run build` with the mini-instance or `core/beispiel-stadt` and a frozen
   `CHREISPLUS_BUILD_TIME`
6. `npm run test:apca`
7. `npm run test:a11y` against the built standalone Node handler

The Astro 7 boundary also performs the diagnostic build from section 5 and a visual
browser smoke check focused on inline spacing and invalid nesting risks introduced by
the Rust compiler and JSX whitespace behavior.

Existing tests already cover sitemap content, export files, hit-filter files,
SSR behavior, accessibility, and contrast. Add one explicit positive assertion that
Pagefind indexed a non-zero number of pages; checking only process success or the
presence of `pagefind.js` is insufficient.

No existing assertion may be weakened, skipped, or removed except a test whose sole
subject is a workaround that the measured Astro 7 result makes obsolete.

CI must repeat the Python pipeline build of `core/beispiel-stadt`, web tests,
production build, APCA checks, and Playwright/axe checks before the upgrade is
merge-ready.

## 7. Documentation and process correction

Do not rewrite historical implementation plans. New plans must reference
`core/web/package.json` as the source of the web framework version instead of copying
an Astro major into the Tech Stack line.

Create `docs/superpowers/handovers/TEMPLATE.md` with these rules:

- Verify version, hosting, and service facts at writing time against primary sources
  such as the package registry, official documentation, and repository configuration;
  never rely on recollection.
- Use Graphify to establish codebase context.
- Use Impeccable for frontend and UI work within that skill's scope.
- Use Cursor coding models for implementation and code writing. Use frontier models
  only when the task specifically requires their additional review capability,
  especially for code or security review.

Update `core/web/README.md` and
`docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md` only where the final
Astro 7 evidence changes version-specific wording or the workaround architecture.

## 8. Commit boundaries

The intended history is:

1. Design specification commit.
2. Astro 5 → 6 implementation commit.
3. Astro 6 → 7 implementation and final documentation commit.

Each implementation commit must be independently buildable and green. Unrelated
tracked or untracked workspace changes are excluded from all commits.

## 9. Acceptance

- `core/web/package.json` ends on Astro `^7.3.2` and `@astrojs/node` `^11.1.5`.
- `core/web/package-lock.json` records the matching dependency graph.
- Both major boundaries passed the complete local verification suite.
- CI is green end to end.
- Static URLs, sitemap, exports, SSR behavior, Pagefind scope, accessibility, and
  contrast remain equivalent to the baseline.
- The filter-prerender workaround is retained or removed based on the documented
  Astro 7 build evidence.
- No test was weakened or skipped.
- The Handover template and future-plan version rule are present.
