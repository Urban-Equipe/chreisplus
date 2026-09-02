# Ruff + Biome Lint Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Ruff for `core/` Python and Biome for `core/web`, clean the existing trees, and fail CI on lint/format regressions.

**Architecture:** Install each tool in its existing package manager (`uv` / npm), commit minimal config at defaults/recommended, auto-fix the in-scope trees once, then add CI steps next to the existing pytest and `typecheck` gates. No pre-commit hooks; no second JS linter.

**Tech Stack:** Python 3.12, uv, Ruff; Node 22, npm, `@biomejs/biome` 2.x; GitHub Actions `.github/workflows/ci.yml`.

## Global Constraints

- Design spec: `docs/superpowers/specs/2026-09-02-ruff-biome-lint-design.md`
- Ruff is a **dev** dependency only (`dependency-groups.dev`), never a runtime `[project].dependencies` entry
- Biome only — do not add ESLint, Prettier, or oxlint
- No `.pre-commit-config.yaml`
- Lint failures fail CI (same policy as `npm run typecheck`)
- Do not import or hardcode `instance-zuerich/` in `core/web/` or `core/src/chreisplus/`
- Do not commit `dist/`, `node_modules/`, `.astro/` cache, `graphify-out/`, or generated instance JSON
- Root `README.md` has no developer-command section for lint — **do not** add one in this slice (YAGNI)
- Narrow `# noqa` / Biome ignores only for concrete false positives; prefer fixing code
- Commits: follow user request / plan steps; do not include `.cursor/`

## File map

| Path | Change |
|------|--------|
| `core/pyproject.toml` | Add `[dependency-groups] dev = ["ruff…"]` and `[tool.ruff]` / `[tool.ruff.lint]` |
| `core/uv.lock` | Refresh via `uv sync --project core` |
| `core/src/**/*.py`, `core/tests/**/*.py` | Auto-fixed by `ruff check --fix` / `ruff format` as needed |
| `core/web/package.json` | Add `@biomejs/biome` + `lint` / `lint:fix` scripts |
| `core/web/package-lock.json` | Refresh via `npm install` |
| `core/web/biome.json` | **Create** — recommended linter + Astro experimental HTML support + ignores |
| `core/web/src/**`, `core/web/test/**`, `core/web/scripts/**`, root configs | Auto-fixed by `biome check --write` as needed |
| `.github/workflows/ci.yml` | Add Ruff steps after `uv sync`; add `npm run lint` after `npm ci` |

---

### Task 1: Ruff install, config, and Python cleanup

**Files:**
- Modify: `core/pyproject.toml`
- Modify: `core/uv.lock` (via `uv sync`)
- Modify: any files under `core/src/` and `core/tests/` that Ruff reports

**Interfaces:**
- Produces: `uv run --project core ruff` available; `[tool.ruff]` with `target-version = "py312"`, `src = ["src", "tests"]`
- Consumes: nothing from later tasks

- [ ] **Step 1: Extend `core/pyproject.toml`**

Append (keep existing sections intact):

```toml
[dependency-groups]
dev = [
  "ruff>=0.12",
]

[tool.ruff]
target-version = "py312"
src = ["src", "tests"]

[tool.ruff.lint]
# Defaults (E4, E7, E9, F). Widen only if a later task needs it.
```

- [ ] **Step 2: Sync the lockfile**

Run (from repo root):

```bash
uv sync --project core
```

Expected: `ruff` appears in `core/uv.lock`; command exits 0.

- [ ] **Step 3: Run Ruff check (expect violations or confirm clean)**

```bash
uv run --project core ruff check src tests
```

Working directory: `core/` **or** pass paths via:

```bash
uv run --project core ruff check core/src core/tests
```

Prefer running with cwd `core/` so `src`/`tests` match `[tool.ruff].src`:

```bash
cd core && uv run ruff check src tests
```

Expected: either a list of violations (exit ≠ 0) or already clean (exit 0). Do **not** skip Step 4 even if clean — still run format.

- [ ] **Step 4: Auto-fix lint + format**

```bash
cd core && uv run ruff check --fix src tests && uv run ruff format src tests
```

Expected: exit 0; files may change.

- [ ] **Step 5: Re-check until green**

```bash
cd core && uv run ruff check src tests && uv run ruff format --check src tests
```

Expected: both exit 0. If a rule is a clear false positive, add the narrowest `# noqa: CODE` or `[tool.ruff.lint.per-file-ignores]` entry and re-run — do not disable whole rule groups.

- [ ] **Step 6: Sanity — pytest still passes**

```bash
uv run --project core pytest -v
```

Expected: all tests pass (same as before this task).

- [ ] **Step 7: Commit**

```bash
git add core/pyproject.toml core/uv.lock core/src core/tests
git commit -m "$(cat <<'EOF'
chore: add Ruff and fix Python lint/format

EOF
)"
```

Only stage Python files Ruff actually touched under `core/src` and `core/tests`.

---

### Task 2: Biome install, config, and web cleanup

**Files:**
- Create: `core/web/biome.json`
- Modify: `core/web/package.json`
- Modify: `core/web/package-lock.json` (via npm)
- Modify: in-scope web sources Biome rewrites

**Interfaces:**
- Consumes: none (independent of Task 1 tooling)
- Produces: `npm run lint` / `npm run lint:fix` in `core/web`

- [ ] **Step 1: Install Biome**

```bash
cd core/web && npm install --save-dev @biomejs/biome@^2.4
```

Expected: `@biomejs/biome` in `devDependencies`; lockfile updated; exit 0.

- [ ] **Step 2: Add npm scripts to `core/web/package.json`**

Ensure `scripts` contains (merge with existing keys; do not remove `test`, `typecheck`, `build`, etc.):

```json
"lint": "biome check .",
"lint:fix": "biome check --write ."
```

- [ ] **Step 3: Create `core/web/biome.json`**

```json
{
  "$schema": "https://biomejs.dev/schemas/2.4.0/schema.json",
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "includes": [
      "src/**",
      "test/**",
      "scripts/**",
      "astro.config.ts",
      "vitest.config.ts",
      "package.json",
      "tsconfig.json",
      "biome.json"
    ],
    "ignoreUnknown": true
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true
    }
  },
  "html": {
    "experimentalFullSupportEnabled": true,
    "formatter": {
      "enabled": true
    }
  },
  "css": {
    "formatter": {
      "enabled": true
    }
  },
  "assist": {
    "enabled": true,
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  }
}
```

If the installed Biome version’s schema URL differs (patch), point `$schema` at the matching version from `node_modules/@biomejs/biome/package.json` / docs — do not invent a second config file.

**Note:** `dist/`, `.astro/`, and `node_modules/` are outside `files.includes` and must stay that way. If Biome still picks up fixture JSON noise under `test/fixtures/**`, narrow with a negated include (Biome 2 `!` syntax) only after seeing the failure, e.g. add `"!test/fixtures/**"` to `files.includes`.

- [ ] **Step 4: Run lint (baseline)**

```bash
cd core/web && npm run lint
```

Expected: exit ≠ 0 with findings, or already clean. Proceed to fix either way.

- [ ] **Step 5: Auto-fix**

```bash
cd core/web && npm run lint:fix
```

Expected: exit 0, or remaining errors that need manual edits / narrow ignores.

- [ ] **Step 6: Resolve remaining issues**

For each remaining diagnostic:

1. Prefer a small code fix.
2. If Astro experimental support false-positives: add a file-level or `overrides` ignore for that rule on `**/*.astro` only.
3. Never add ESLint/Prettier to paper over gaps.

Re-run until:

```bash
cd core/web && npm run lint
```

exits 0.

- [ ] **Step 7: Sanity — typecheck + unit tests**

```bash
cd core/web && npm run typecheck && npm test
```

Env for tests (if required by harness, same as CI):

```bash
cd core/web && CHREISPLUS_BEISPIEL_BUILD="$(pwd)/../beispiel-stadt" npm test
```

If `beispiel-stadt` data is missing, run once:

```bash
uv run --project core chreisplus run --instance core/beispiel-stadt --force
```

then re-run tests. Expected: typecheck clean; vitest pass.

- [ ] **Step 8: Commit**

```bash
git add core/web/package.json core/web/package-lock.json core/web/biome.json
git add core/web/src core/web/test core/web/scripts core/web/astro.config.ts core/web/vitest.config.ts
git commit -m "$(cat <<'EOF'
chore: add Biome and fix web lint/format

EOF
)"
```

Stage only paths Biome actually changed plus the new config/deps.

---

### Task 3: Wire CI lint gates

**Files:**
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: Task 1 (`uv run --project core ruff …`), Task 2 (`npm run lint`)
- Produces: CI fails on Ruff or Biome regressions

- [ ] **Step 1: Insert Ruff steps after `uv sync`**

In `.github/workflows/ci.yml`, after:

```yaml
      - run: uv sync --project core
```

add:

```yaml
      - run: uv run --project core ruff check
        working-directory: core
      - run: uv run --project core ruff format --check
        working-directory: core
```

Keep the existing pytest and `chreisplus run` steps unchanged and **after** these Ruff steps.

- [ ] **Step 2: Insert Biome after `npm ci`**

After:

```yaml
      - run: npm ci
        working-directory: core/web
```

add:

```yaml
      - run: npm run lint
        working-directory: core/web
```

Keep `npm test`, `typecheck`, and `build` after lint, unchanged.

- [ ] **Step 3: Full local CI dress rehearsal**

From repo root:

```bash
uv sync --project core
cd core && uv run ruff check && uv run ruff format --check && cd ..
uv run --project core pytest -v
uv run --project core chreisplus run --instance core/beispiel-stadt --force
cd core/web && npm ci && npm run lint && \
  CHREISPLUS_BEISPIEL_BUILD="$(cd .. && pwd)/beispiel-stadt" npm test && \
  npm run typecheck && \
  CHREISPLUS_INSTANCE="$(cd .. && pwd)/beispiel-stadt" \
  CHREISPLUS_BUILD_TIME="2026-09-01T10:30:00+02:00" npm run build
```

Expected: every command exits 0.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "$(cat <<'EOF'
ci: run Ruff and Biome in the test workflow

EOF
)"
```

---

### Task 4: Acceptance checklist (no new code)

**Files:** none (verification only)

- [ ] **Step 1: Confirm acceptance criteria from the spec**

| # | Check | Command / evidence |
|---|--------|-------------------|
| 1 | Ruff check + format | `cd core && uv run ruff check && uv run ruff format --check` → 0 |
| 2 | Biome | `cd core/web && npm run lint` → 0 |
| 3 | Suite still green | pytest + vitest + typecheck + build as in Task 3 Step 3 |
| 4 | No pre-commit / ESLint / Prettier | `test ! -f .pre-commit-config.yaml`; `rg -n '"eslint"|"prettier"|"oxlint"' core/web/package.json` finds nothing |

- [ ] **Step 2: Stop**

If all rows pass, this plan is done. Do not open a PR unless the user asks.

---

## Spec coverage (self-review)

| Spec requirement | Task |
|------------------|------|
| Ruff as uv dev dependency + `[tool.ruff]` py312 | Task 1 |
| Ruff check + format cleanup | Task 1 |
| Biome devDependency + `biome.json` + scripts | Task 2 |
| Biome cleanup; Astro via experimental HTML support; narrow ignores only | Task 2 |
| CI Ruff after sync; CI `npm run lint` after `npm ci` | Task 3 |
| No README lint section unless already present (skip) | Global Constraints |
| No pre-commit; no ESLint/Prettier | Global Constraints + Task 4 |
| Acceptance §8 | Task 4 |

**Placeholders:** none. **Type consistency:** N/A (tooling).
