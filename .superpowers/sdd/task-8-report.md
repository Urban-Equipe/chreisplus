# Task 8 report

## Status

Complete. Tokenized search, diagnosis, report-form, map, list, and agenda surfaces; restructured `SiteSuche` without changing its JS-free GET behavior.

## Implementation

- Added token-backed control, table, popup, attribution, footer, agenda, and result-list styling with safe color fallbacks.
- Added `.hl1`/`.hl2` casing utilities and an unused CSS-only `.badge-eigenschaft`; no placeholder data was added to markup.
- Added `remaining-surfaces-css.test.ts` to lock token use, utilities, placeholder absence, and search semantics.

## Verification

- TDD red: focused test failed all 3 assertions before implementation; focused green: 3/3 passed.
- Full Vitest: 35 files passed, 1 skipped; 245 tests passed, 1 skipped.
- Build: `CHREISPLUS_INSTANCE=../beispiel-stadt npm run build` passed; Pagefind indexed 9 pages.
- TypeScript passed; scoped Biome passed for all 8 Task 8 files; design detector returned no findings.

## Commit

`647f70d feat(web): apply design tokens across liste, karte, suche, and diagnosis CSS`

## Concerns

Repository-wide Biome still reports pre-existing diagnostics in unrelated files; Task 8 files are clean. npm prints the existing unknown `devdir` warning.

## Important review finding fix

- Added `ThemeStyles` and `theme.css` to search, agenda, source-reporting, both reporting status pages, and the public 404 page.
- Extended the `beispiel-stadt` build test to assert that each generated page contains the active-season `--color-type-aktivitaet:#F1471D` variable.
- TDD red: the focused build test failed first on `de/suche/index.html`, then exposed the same missing output on `404.html`.
- Verification: focused/covering Vitest passed (3 files, 6 tests), TypeScript passed, and edited-file diagnostics were clean.
