# Overall review fix — OpenData Treffpunkte

**Branch:** `feature/opendata-treffpunkte`  
**Worktree:** `/Users/lars/Sites/chreisplus/.worktrees/opendata-treffpunkte`  
**Date:** 2026-09-09  
**Modellklasse:** Cursor-Modell (Umsetzung)

## Status

**Complete.** All five overall-review blockers addressed; gates green; live smoke passed.

## Commits

| SHA | Message |
| --- | --- |
| `6b1e602` | `fix(core): count missing media keys and preserve stock on zero selection` |
| `b22a0b2` | `style(web): preserve BR line breaks in detail values` |
| `5d7ccd9` | `docs: correct OpenData spec and record overall fix evidence` |

## Changes

### 1. Media planner — missing key counts

**Files:** `core/src/chreisplus/media/zip_images.py`, `core/tests/media/test_zip_images.py`

- Added `_usable_record_key()`; every adapter record whose configured `record_key` does not resolve to a non-empty string increments `MediaStats.missing`.
- Usable-key deduplication and `matched` / `selected` / `orphaned` semantics unchanged.
- Tests: `test_records_without_usable_record_key_count_as_missing`, `test_all_record_keys_missing_still_counts_archive_orphans`.

### 2. Runner — zero-selection stock preservation

**Files:** `core/src/chreisplus/runner.py`, `core/tests/test_runner.py`

- Before import loop: if a healthy `MEDIA_UPDATED` plan has `selected == 0` and the live target image directory contains files, call `_hold_zero_selection_media()`.
- Sets `preserve_stock`, `MEDIA_PRESERVED`, loads `preserved_bilder`, emits `media_preserved` at **alert** severity with stable message prefix `zero images selected:`.
- Skips commit and preserved-mode prune (`preserve_stock` gate).
- Calls `_drop_unpublished_bilder()` before publish so existing docs keep stored refs and new docs lose unpublished bilder.
- `_MediaRun.report()` now surfaces `prepared.stats` whenever staging stats exist (preserved zero-selection runs show meaningful counters).
- Offline regressions: renamed `record_key`, non-matching `path_regex` with populated stock, initial empty stock (no false alert).

### 3. Design spec — `bild_urheber`

**File:** `docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md`

- Removed incorrect claim that canonical JSON stores `bild_urheber: null`; documents normalization omission instead.

### 4. Detail CSS — `pre-line`

**Files:** `core/web/src/styles/detail.css`, `core/web/test/detail.test.ts`

- Added `white-space: pre-line` to `.detail-zusatz__value`.
- CSS contract assertion in `detail.css grid contract` describe block.

### Out of scope (explicit)

- RAM optimization (retain all candidate bodies before limit).
- Stale staging/backup sibling sweep after hard process death.

## Gate evidence

| Gate | Command | Result |
| --- | --- | --- |
| Ruff check | `ruff check` (core) | pass |
| Ruff format | `ruff format --check` (core) | pass (82 files) |
| Python focused | `pytest -k "zero_selection or usable_record_key or all_record_keys"` | **5 passed** |
| Python full | `pytest -v` | **399 passed**, 1 skipped, 11.46s |
| beispiel-stadt regen | `chreisplus run --instance ../beispiel-stadt --force` | exit 0 |
| e2e beispiel-stadt | `pytest tests/test_e2e_beispiel_stadt.py` | **12 passed**, 0.97s |
| Web full Vitest | `npm test` | **778 passed**, 1 skipped, 68.7s |
| Typecheck | `npm run typecheck` | exit 0 |
| Lint | `npm run lint` | exit 0 (25 warnings, 0 errors) |
| Build | `CHREISPLUS_INSTANCE=../beispiel-stadt npm run build` | exit 0 (9 Pagefind pages) |
| APCA | `npm run test:apca` | **13 passed** |
| A11y | `npm run test:a11y` (preview :4321) | **30 passed**, 6.6s |
| Live smoke | `CHREISPLUS_LIVE_OPENDATA=1 pytest tests/live/test_zuerich_opendata_live.py` | **1 passed**, 11.32s |

### Live smoke output

```
Quartiertreffs: {'records': 29, 'kontakt': 26, 'merkmale': 29, 'adresse': 29, 'oeffnungszeiten': 1}
Spielplätze: {'records': 188, 'kontakt': 182, 'merkmale': 188, 'adresse': 187, 'oeffnungszeiten': 0}
Spielplätze mit Bild: 128
media: {'status': 'updated', 'matched': 1019, 'selected': 128, 'missing': 60, 'orphaned': 13, 'invalid': 0}
```

## Concerns (remaining / pre-existing)

- Archive **failure** preserved runs still report zero counters (`prepared` is absent); only zero-selection hold retains stats via existing `prepared`.
- `zero_records` suppression still emits `media_preserved` at **warn** severity (distinct from zero-selection **alert**).
- Preserved reports still omit a preserved-image byte/volume count (Task 5 minor finding).
- Staging/backup siblings after hard kill remain unswept (deferred).
- Peak memory still holds all valid ZIP bodies before per-key limit (deferred).

## Files touched

```
core/src/chreisplus/media/zip_images.py
core/src/chreisplus/runner.py
core/tests/media/test_zip_images.py
core/tests/test_runner.py
core/web/src/styles/detail.css
core/web/test/detail.test.ts
docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md
.superpowers/sdd/overall-fix-report.md
```
