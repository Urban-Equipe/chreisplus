# SDD Progress — feature/opendata-treffpunkte

Branch: feature/opendata-treffpunkte
Base: feature/astro-7-upgrade (b1100d0)
Plan: docs/superpowers/plans/2026-09-09-opendata-treffpunkte.md
Spec: docs/superpowers/specs/2026-09-09-opendata-treffpunkte-design.md
Workspace: /Users/lars/Sites/chreisplus/.worktrees/opendata-treffpunkte
HEAD: 83b1056

## Baseline

- Python: 203 passed
- Web: 738 passed, 1 skipped
- Preflight: media enrichment remains adapter-independent

## Completed

Task 1: complete (commits ba24e2b..a0fc229, review clean after schema/type fixes)

Deferred cross-task checks: media failure preservation is Task 5; fixture-only
CI and opt-in live behavior are Task 6.

Task 2: complete (commits a0fc229..947a2b6 plus 58b1f20, review clean after coordinate-cardinality and Ruff fixes)

Task 3: complete (commits 947a2b6..53f7153, review clean after HTML/dedup/format fixes)

Task 4: complete (commits 58b1f20..6721070, review clean after stream/WebP/mode/codec fixes)

Task 5: complete (commits 6721070..d0290ff, review clean after zero-record/manual/timeout/publish fixes)

Task 6: complete (commits d0290ff..b2f2e7b, review clean after live data-quality fixes)

Task 7: complete (commits b2f2e7b..c0b2b6c, review clean after URL/build/lint fixes)

Task 8: complete (commits c0b2b6c..aeb1578, review clean after a11y/URL/CSS fixes)

Task 9: complete (commits ad4dd48, d2591d9, 32afeec; final verification 2026-09-09)

Overall review fix pass 1 (`32afeec..4cee756`): `6b1e602` missing-media keys and
zero-selection preserve stock; `b22a0b2` BR line breaks in detail values;
`4cee756` spec correction and overall-fix evidence.

Overall review fix pass 2 (`4cee756..83b1056`): `b8ededf` media counter contract
and preserve-stock pruning; `4680d3a` Treffpunkt description `pre-line`;
`27bb3bd` media contract alignment; `83b1056` overall-fix-report SHA fix.

**Approved** at HEAD `83b1056` — frontier overall review, no Critical/Important.

### Task 9 final gates (2026-09-09, verified after overall fixes)

| Gate | Result |
| --- | --- |
| `ruff check` | pass |
| `ruff format --check` | pass |
| `pytest -v` | **403 passed**, 1 skipped |
| `chreisplus run --instance beispiel-stadt --force` | exit 0 |
| `npm test` | **779 passed**, 1 skipped |
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0 (25 warnings, 0 errors) |
| `CHREISPLUS_INSTANCE=../beispiel-stadt npm run build` | exit 0 (9 detail pages, Pagefind 9 pages) |
| `npm run test:apca` | 13 passed |
| `npm run test:a11y` | **30 passed** |

Live smoke (Task 9 prior run, not re-run after overall fixes): Quartiertreffs
29, Spielplätze 188, Spielplätze mit Bild 128; media `updated` matched 1019
selected 128 missing 60 orphaned 13 invalid 0. Final healthy selection path
unchanged — overall fixes did not alter archive join or image selection logic.

Export boundaries: no Zürich catalogue field names in `core/src` or
`core/schemas/treffpunkt.json`; no `kontakt`/`oeffnungszeiten`/`merkmale`/`bilder`
in `core/web/dist/export`.

Worktree clean at HEAD `83b1056`; no generated or live artifacts tracked or
committed.

Design spec updated for adapter-independent media, hash-based filenames, ZIP
codec boundaries, mapping expression chains, preserved/timeout media states,
Spielplatz field cleanup, Astro build media publication (approved at review).

## Minor findings

- Task 3: html_text does not split attributed br, headings, or table cells.
- Task 3: optional plain-path arrays can normalize to schema-invalid empty lists.
- Task 3: wochentage lacks minProperties; Task 6 must include every weekday path in `when`.
- Task 3: localized bezeichnung intentionally follows permissive localized-title keys.
- Task 3: quelle transform should eventually enum `html_text`; programmatic malformed expressions raise TypeError.
- Task 3: missing-when omission and invalid-when type branches lack direct tests.
- Task 4: unsupported compression on any entry, including non-images, preserves old media for the whole run.
- Task 4: stale staging/backup siblings are not swept after hard process death.
- Task 4: all valid candidate bodies are retained before the per-key limit, increasing peak memory.
- Task 4: legal directory/file normalized-name collisions fail the media run.
- Task 4: programmatic MediaConfig without named key group raises IndexError.
- Task 4: duplicate path, size mismatch, and jpeg canonicalization branches lack direct coverage.
- Task 4: rollback test monkeypatches the shared os.replace module function.
- Task 5: publish-failure fallback can restore already-invalid stored bilder without revalidation.
- Task 5: failed backup restore is suppressed behind a generic media warning.
- Task 5: fixed 60-second media budget may be tight for very slow archives.
- Task 5: timed-out media workers are joined by Python at interpreter exit.
- Task 5: media paths re-read canonical JSON several times.
- Task 5: prune-failure test patches Path.unlink globally with a filename filter.
- Task 5: dry-run stages bytes transiently and may remove a pre-existing empty media directory.
- Task 5: preserved-mode pruning has no rollback, though retained references are protected.
- Task 5: media report is absent when source YAML itself cannot load.
- Task 5: media_failed messages may expose raw URLs/paths and may occur more than once.
- Task 5: preserved reports do not include a preserved-image volume.
- Task 5: organisation-source media pruning is not implemented.
- Task 6: hindernisfreiheit remains lossless raw source codes without codelist labels.
- Task 6: Quartiertreff labels may duplicate addresses.
- Task 6: underscore-joined catalogue values remain one lossless string.
- Task 6: live smoke has structural but no population floor for opening hours.
- Task 6: monthly Betriebsferien flags may become stale between imports.
- Task 7: redundant internal alias for the shared entity media prefix.
- Task 7: build-media tests perform an extra full cleanup rebuild.
- Task 7: filesystem sync helper lives under the Astro integrations directory.
- Task 7: near-canonical relative/case-variant bilder paths pass through unchanged but producer never emits them.
- Task 8: ICS negative assertion for German weekday text is weak.
- Task 8: mini fixture lacks a real image file and one suite label does not read the named fixture.
- Task 8: bare-DNS merkmal behavior is unit-tested but not in built fixture HTML.
- Task 8: component repeats merkmal link rendering and parses parts at template time.
- Task 8: exact `www.` can normalize despite lacking a host.
- Pre-existing: beispiel-stadt Quelle link can expose a file: source_url.
- Overall review: `media_preserved` / archive-failure report wording does not distinguish zero-record hold, zero-selection hold, and archive failure.
- Overall review: spec counter sentence grammar and publish-failure enumeration could be clearer.
- Overall review: source-level `pre-line` on Treffpunkt description lacks a dedicated YAML/integration test.
- Overall review: hard-kill between preserve-stock prune and entity delete leaves a narrow inconsistent window.
- Overall review: bool/float external IDs coerce to strings but odd types (e.g. nested values) still behave inconsistently at media join.
