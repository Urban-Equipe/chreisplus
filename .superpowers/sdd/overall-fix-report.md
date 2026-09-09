# Overall review fix — OpenData Treffpunkte

**Branch:** `feature/opendata-treffpunkte`  
**Worktree:** `/Users/lars/Sites/chreisplus/.worktrees/opendata-treffpunkte`  
**Date:** 2026-09-09  
**Modellklasse:** Cursor-Modell (Umsetzung)

## Status

**Complete.** Overall-review Important items and related low-risk Minors closed; gates green.

## Commits (this pass)

| SHA | Message |
| --- | --- |
| `b8ededf` | `fix(core): tighten media report counters and preserve-stock pruning` |
| `4680d3a` | `style(web): pre-line on Treffpunkt description prose` |
| `27bb3bd` | `docs: align media contract and overall fix report` |

Prior pass: `6b1e602`, `b22a0b2`, `4cee756`.

## Changes (this pass)

### 1. `_MediaRun.report()` counter contract

**Files:** `core/src/chreisplus/runner.py`, `core/src/chreisplus/report.py`, design spec

- Prepared-plan counters exposed only when `status == updated` **or** `preserve_stock` is true.
- Discarded/none plans, archive-failure preserved runs, and ordinary zero-record holds report all-zero counters.
- Tests: `test_geo_required_discard_reports_media_none_with_zero_counters`, extended `test_zero_records_keep_media_stock_while_deletion_is_suppressed` (warn `media_preserved`, zero counters).

### 2. Zero-selection vs zero-record hold

**File:** `core/src/chreisplus/runner.py`

- `_hold_zero_selection_media()` skips empty record batches; zero-record hold retains warn severity and original message.

### 3. Preserve-stock pruning of removed entities

**File:** `core/src/chreisplus/runner.py`, `core/tests/test_runner.py`

- `preserve_stock` mode still calls `_prune_preserved_images()` for observed/ref safety; only unobserved entity bytes are removed.
- Test: `test_zero_selection_prunes_removed_entity_images`.

### 4. Numeric `record_key` coercion

**Files:** `core/src/chreisplus/media/zip_images.py`, `core/src/chreisplus/runner.py`, tests

- `coerce_record_key()` mirrors runner external-ID coercion (`str(value).strip()`, empty → missing).
- Tests: `test_numeric_record_key_is_coerced_like_external_ids`, `test_numeric_record_key_selects_images_in_runner`.

### 5. Treffpunkt description `pre-line`

**Files:** `core/web/src/styles/detail.css`, `core/web/src/pages/de/treffpunkt/[slug].astro`, `core/web/test/detail.test.ts`

- `.detail-prose__beschreibung` with CSS/build contract.

### 6. Spec / docs

**File:** `docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md`

- Normalization sentence: *Die Normalisierung nimmt Felder ohne verwendbaren Wert nicht ins kanonische JSON auf.*
- Media counter contract and `missing` semantics documented on `MediaStats` and in spec.

## Gate evidence

| Gate | Result |
| --- | --- |
| Ruff check / format | pass |
| Python focused (`numeric`, `geo_required`, `zero_selection`, `zero_records_keep`, `usable_record_key`) | **9 passed** |
| Python full | **403 passed**, 1 skipped, 11.36s |
| beispiel-stadt regen | exit 0 |
| Web Vitest | **779 passed**, 1 skipped, 67.8s |
| typecheck / lint | pass (25 warnings, 0 errors) |
| build (beispiel-stadt) | exit 0 (9 Pagefind pages) |
| APCA | **13 passed** |
| A11y | **30 passed**, 6.6s |
| Live smoke | **omitted** — healthy selection path unchanged from prior pass (128 selected, media updated) |

## Concerns (remaining / deferred)

- Archive-failure preserved runs report zero counters (by design after this pass).
- Preserved-image byte/volume count not in report.
- Stale staging/backup sweep and RAM peak optimization still deferred.

## Files touched (this pass)

```
core/src/chreisplus/media/zip_images.py
core/src/chreisplus/runner.py
core/src/chreisplus/report.py
core/tests/media/test_zip_images.py
core/tests/test_runner.py
core/web/src/styles/detail.css
core/web/src/pages/de/treffpunkt/[slug].astro
core/web/test/detail.test.ts
docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md
.superpowers/sdd/overall-fix-report.md
```
