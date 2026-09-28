# SDD Progress — feature/city-start-page

Branch: feature/city-start-page
Base: origin/main (ec10a1b)
Plan: docs/superpowers/plans/2026-09-25-start-page.md
Spec: docs/superpowers/specs/2026-09-25-start-page-design.md
Workspace: /Users/lars/Sites/chreisplus
HEAD: 71df47c

## Baseline

Checkpoint commit `d2187d0` keeps the in-progress city start draft. Do not discard it.

## Completed

Task 1: complete (commits d2187d0..abee7f9, review clean)

Task 2: complete (already in d2187d0, no new commit, review clean)

Task 3: complete (commits abee7f9..71df47c, review clean after hint/chevron fix)

Task 4: complete (commit e6b444b, task review clean). Finish review disposition fix; remaining items are shared EntryCard chrome, outside this page. One fix batch only.

Branch review: complete (commit f5eb988, re-review ready to merge). Critical Caddy SSR and Important card-title, brief, and README items fixed.

## Carousel — feature/highlight-carousel

Plan: docs/superpowers/plans/2026-09-28-highlight-carousel.md
Spec: docs/superpowers/specs/2026-09-28-highlight-carousel-design.md
Base before Task 1: 840a7b9
Workspace: /workspace

Carousel tasks are not the start-page tasks above. None are complete yet.

Task 1: complete (commits 840a7b9..bd24cc8). Human kept ink/paper `pickMarkerText` on the raw fill. Contrast misses on 5 of 12 season fills are deferred. Minor for final review: theme-load assertions match the property name only.

Carousel Task 2: complete (commits bd24cc8..5b610d0, review clean). Minor for final review: recorded test run used Node v22.14.0. End-button disabled state can disagree with the click handler until Task 4 removes the buttons; the brief forbade editing the mount in this task.

Carousel Task 3: complete (commits 5b610d0..528e8d9, review clean). Minor for final review: `data-type` assertions are `toContain` as the brief required, so they do not lock the attribute to the `li`. Full-suite Astro config warnings are pre-existing.

Carousel Task 4: complete (commits 528e8d9..b7fc2e2, review clean after wrap-scroll and zero-width settle fixes).

Branch review of f49786c..b7fc2e2: four Important findings fixed in 8ff5943, 1ccbdf8, and ccbb0b4 (1178 passed). Clone landing now jumps to the real slide. Re-review in progress. Reduced-motion snap was checked in headless Chrome only.

## Minors for the final branch review

- `theme-load` assertions match the `--color-type-*-on-fill` property name only.
- Task 2's recorded test run used Node v22.14.0. Later tasks used v24.21.0.
- Banner `data-type` assertions are `toContain`, so they do not lock the attribute to the `li`.
- Full-suite Astro config warnings are pre-existing invalid-fixture cases.
- Human kept ink/paper `pickMarkerText` on the raw fill. Five of twelve season/type pairs miss Lc 60 or 4.5:1. Secondary colours for every type are a follow-up, not part of this branch.
- Plan-mandated: a pointer already over the carousel at mount does not pause the timer.
