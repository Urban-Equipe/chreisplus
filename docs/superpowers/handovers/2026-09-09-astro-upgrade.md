# Handover — Astro 5 → 7 upgrade

**Modellklasse:** Cursor-Modell. Das ist Umsetzungsarbeit (Upgrade, Tests, Fixes). Frontier nur, wenn du das Ergebnis anschliessend reviewst. Siehe [`AGENTS.md`](../../../AGENTS.md).


Paste this into a **new** Cursor chat on repo `Urban-Equipe/chreisplus`, branch `main`. Invoke Superpowers (brainstorm → spec → plan) before writing code.

**This session is only the framework upgrade.** No product features, no new packages from the Block list. Do not touch the Python pipeline except where a test breaks.

**Run this only after the current block has landed on `main`.** An upgrade mid-slice mixes two kinds of failure and makes bisecting impossible.

---

## 0. Why this exists

`core/web/package.json` pins `"astro": "^5.18.2"`. Checked against the npm registry on **2026-09-09**:

| Line | First | Last |
|---|---|---|
| 5.x | 2024-12-03 | **5.18.2 · 2026-05-26** ← we are here |
| 6.x | 2026-03-10 | 6.4.8 · 2026-06-17 |
| **7.x** | 2026-06-22 | **7.3.2 · 2026-09-08** ← `latest` |

5.18.2 is the **last** 5.x release. That line has had no update for over three months. The caret `^5` also prevents npm from ever moving past it.

**There was never a decision to stay on 5.** "Astro 5" appears in the Tech-Stack line of every plan, propagated from `docs/superpowers/plans/2026-08-28-block2.1-fundament.md` (2026-08-28) — by which date Astro 7 had already been out for two months. It is an inherited default from a model's training-time prior, copied forward by every later plan. Every other dependency in the repo is current (TypeScript 7, `@types/node` 26, MapLibre 6, nodemailer 10), so this is an oversight, not a conservative policy.

The technical concept requires dependency care under *Nicht-funktionale Anforderungen → Sicherheit*, and the platform must be handed over after 2027. Starting that handover two majors behind is avoidable debt.

## 1. Verified facts (do not re-derive from memory)

- `astro@7.3.2` — `engines`: node `>=22.12.0`, npm `>=9.6.5`. The repo targets Node 22 → **compatible**.
- `@astrojs/node@11.1.5` — `peerDependencies: { "astro": "^7.2.1" }`. The repo has `@astrojs/node@^9.5.5`, which pairs with Astro 5. **The adapter must move to 11.x in the same step.**
- Adapter major mapping: 9.x ↔ Astro 5, 10.x ↔ Astro 6, 11.x ↔ Astro 7.

**Read the official upgrade guides for v6 and v7 before planning.** Do not rely on any assistant's recollection of what changed — including the notes below, which are about *our* code, not about Astro's changelog.

## 2. Where this repo is most likely to break

Ordered by expected pain.

### 2.1 `core/web/src/integrations/filter-prerender.ts` — check whether it can be deleted

This integration exists only because of an Astro 5 limitation recorded in `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md`:

> With `output: "static"` and `prerender = false` on the catch-alls, Astro does not emit hit filter HTML to `dist/client/` during the main build. A post-build **filter-prerender** step SSR-snapshots every hit path from the Node handler into `dist/client/`.

**First question of this slice: does Astro 7 make that workaround unnecessary?** If per-route prerendering now emits those pages during the normal build, this integration and its tests go away and the upgrade *removes* code.

Do not assume either outcome. Establish it with a build, then decide.

### 2.2 Output mode and per-route `prerender`

`astro.config.ts` currently sets `output: "static"` **with** `adapter: node({ mode: "standalone" })`, and individual routes opt out via `export const prerender = false`. Verify that this combination is still the documented way to express hybrid rendering in 7.

### 2.3 The other three integrations

`build-meta.ts`, `detail-seo.ts`, `offene-exporte.ts` use only `astro:build:done` — a stable public hook. Low risk, but assert their outputs (`sitemap.xml`, `robots.txt`, `export/`) byte-for-byte where the tests already do.

### 2.4 i18n routing and rest params

`prefixDefaultLocale: true`, `trailingSlash: "always"`, and `getStaticPaths` with rest parameters (`[...pfad].astro` in the filter routes) are the classic breakage points. The 2.5 plan already flags rest-param shape as version-dependent — re-verify rather than trusting the note.

### 2.5 Pagefind

`npm run build` globs `dist/client/de/{treffpunkt,aktivitaet,ressource}/**/index.html`. If the output layout moves, the search index silently ends up empty. Assert a non-zero index, not just an exit code.

## 3. Route: one major at a time

Do **not** jump 5 → 7 in one commit.

1. `5.18.2 → 6.4.8` with `@astrojs/node@10.1.4`. Green CI. Commit.
2. `6.4.8 → 7.3.2` with `@astrojs/node@11.1.5`. Green CI. Commit.

Two smaller diffs, two migration guides, and a bisectable history. If step 2 proves impossible, step 1 alone already leaves the project better off than today.

## 4. The safety net you have

This is why the upgrade is a bounded task rather than a gamble:

- Vitest unit tests
- build tests against the mini-instance and the paging fixture
- CI build of `core/beispiel-stadt` after a pipeline `--force`
- Playwright + axe accessibility tests
- APCA/WCAG contrast tests
- `tsc --noEmit`, Biome

**Rule: no test is weakened, skipped, or rewritten to make the upgrade pass.** If a test fails, either the code or the expectation is wrong — decide which, and say so in the commit. A green run bought by deleting an assertion is worse than staying on Astro 5.

## 5. Acceptance

1. `npm ci && npm test && npm run typecheck && npm run build` green in `core/web`.
2. CI green end-to-end, including the beispiel-stadt build.
3. Playwright/axe and the APCA tests still green — unchanged.
4. `dist/` output equivalent to before: same URL set in `sitemap.xml`, same `export/` files, Pagefind index non-empty.
5. `package.json` shows `astro@^7.x` and `@astrojs/node@^11.x`; the lockfile is committed.
6. No test was removed or loosened.
7. If `filter-prerender.ts` became unnecessary: removed, with its tests, and the reason recorded in the spec.

## 6. Fix the cause, not just the symptom

Otherwise the next plan says "Astro 5" again.

- Plans must **stop naming a framework version** in their Tech-Stack line. Reference `core/web/package.json` instead.
- Add to the handover template: *Version, hosting and service facts are verified against the source (npm registry, official docs, the repo) at writing time — never from recollection.* This covers the Astro case, the GitHub Pages case (`.github/workflows/pages.yml` is a preview only; the platform runs on the own Infomaniak server behind Caddy) and the next one of its kind.

## 7. Explicitly not in this slice

Product features. New dependencies. Node major changes. Refactors "while we're in there". PocketBase, Caddy, or pipeline changes. Rewriting tests to fit the new version.

## 8. Open questions for brainstorming

- Does Astro 7 remove the need for `filter-prerender.ts`? (§2.1 — decide this first; it changes the size of the slice)
- Is `output: "static"` + adapter + per-route `prerender = false` still the documented hybrid pattern?
- Do the v6 and v7 guides list anything affecting i18n routing, rest params, or `astro:build:done`?
- Does anything in 6/7 change the trailing-slash or `base` behaviour? (Deployment is the own server at `base: "/"` — not GitHub Pages.)
