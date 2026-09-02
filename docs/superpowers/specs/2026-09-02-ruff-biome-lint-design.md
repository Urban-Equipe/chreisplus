# chreisplus — Ruff + Biome lint gate

Date: 2026-09-02  
Status: approved for planning  
Context: Deferred from Block 2.1 (“Ruff as a deliverable” / “Ruff-as-the-main-task”); extended to cover `core/web` with Biome in the same slice.

## 1. Goal

CI and local scripts enforce lint + format for:

- Python under `core/` via **Ruff**
- TypeScript / Astro / related web sources under `core/web/` via **Biome**

The existing tree is cleaned in the same change so the gate starts green. `tsc --noEmit` remains the TypeScript type gate.

## 2. Non-goals

- Pre-commit hooks
- Custom / strict curated rule packs beyond tool defaults + recommended presets
- Moving `pytest` out of runtime dependencies
- A second JS linter (ESLint, oxlint, Prettier) alongside Biome
- Linting generated instance data, `dist/`, `.astro/` build cache, `node_modules/`, `graphify-out/`, or committed lockfile noise beyond what Biome should ignore

## 3. Decisions

| Topic | Choice |
|---|---|
| Scope | Python Ruff **and** web Biome in one PR |
| Web tool | Biome (lint + format) |
| Existing code | Auto-fix everything in scope so CI is green |
| Gate location | CI + local scripts; no pre-commit |
| Approach | Minimal defaults (stock Ruff; Biome recommended) |

## 4. Python (`core/`)

- Add `ruff` as a **uv** `dependency-groups.dev` entry in `core/pyproject.toml` (not a runtime dependency).
- Configure `[tool.ruff]` with `target-version = "py312"` and lint/format over `src` and `tests` (paths relative to `core/`).
- Keep Ruff rule selection at defaults unless a concrete false positive forces a narrow ignore.
- Local / CI commands (from repo root):
  - `uv run --project core ruff check`
  - `uv run --project core ruff format` (CI: `ruff format --check`)

## 5. Web (`core/web/`)

- Add `@biomejs/biome` as a `devDependency`.
- Add `biome.json` under `core/web/` enabling recommended rules.
- Include: `src/`, `test/`, `scripts/`, and root config files (`astro.config.ts`, `vitest.config.ts`, etc.).
- Ignore: `dist/`, `.astro/`, `node_modules/`, lockfiles, and non-source fixture bulk as needed.
- npm scripts:
  - `"lint": "biome check ."`
  - `"lint:fix": "biome check --write ."`
- **Astro:** Biome lints/formats `.astro` where supported. Unsupported edges get a narrow ignore or path exclude — do not add a second linter in this slice.
- Existing `npm run typecheck` (`tsc --noEmit`) stays unchanged.

## 6. CI

Extend `.github/workflows/ci.yml`:

1. After `uv sync --project core`: run `ruff check` and `ruff format --check`.
2. Keep pytest and `chreisplus run …` as today.
3. After `npm ci` in `core/web`: run `npm run lint`, then existing `npm test` / `typecheck` / `build`.

Lint failures fail the job (same policy as typecheck). No warnings-only mode.

## 7. Cleanup & docs

- Run write/fix modes once on in-scope trees and commit those fixes with the tooling.
- Document lint commands only if the root `README.md` already lists developer commands; otherwise scripts + CI are sufficient (YAGNI).

## 8. Acceptance

1. `uv run --project core ruff check` and `uv run --project core ruff format --check` exit 0 for `core/src` + `core/tests`.
2. `cd core/web && npm run lint` exits 0.
3. CI runs both gates; pytest, vitest, typecheck, and Astro build still pass.
4. No pre-commit config and no ESLint/Prettier added.
