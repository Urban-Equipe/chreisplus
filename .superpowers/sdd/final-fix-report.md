# Block 2.9 Theming — Final Fix Report

Date: 2026-09-07
Branch: `feature/block2.9-theming`
Spec: `docs/superpowers/specs/2026-09-07-block2.9-theming-design.md`

Status: **all required findings and all acceptance-relevant minors fixed**; every
gate green (lint, typecheck, 267 vitest, 159 pytest, APCA/WCAG all four seasons,
example build, axe 11/11).

## Commits

| SHA | Subject |
|-----|---------|
| `726cf21` | `fix(web): gate the contrast pairs the theme CSS actually renders` |
| `d4c05d0` | `fix(web): centralize theme asset URLs and keep card images local` |
| `fd44964` | `fix(web): keep monochrome map pins visible and fallback themes isolated` |

Untracked files that predate this wave (`graphify-out/`,
`.superpowers/brainstorm/`, `docs/superpowers/handovers/*`,
`core/web/test-results/`, `test/fixtures/mini-instance/state/build-meta.json`)
and the pre-existing modification of `.superpowers/sdd/progress.md` were left
untouched.

---

## 1. Hub theming (required)

`core/web/src/pages/de/liste/index.astro` and `de/karte/index.astro` rendered
`SiteKopf` and `liste.css`, both of which reference `--color-type-*` and
`--focus-color`, but never emitted the tokens: neither page included
`ThemeStyles` nor the shared `styles/theme.css`. Both now do.

The built-HTML assertion loop in `test/theme-beispiel.test.ts` gained
`de/liste/index.html` and `de/karte/index.html`, and every page in the loop is
now also asserted to carry `--focus-color:`.

Verified in the built output:

```
de/index.html        --focus-color:#D2411D
de/liste/index.html  --focus-color:#D2411D
de/karte/index.html  --focus-color:#D2411D
de/agenda/index.html --focus-color:#D2411D
```

## 2. APCA gate now validates what CSS renders (required)

**Before:** `.marker-link` painted `--color-ink` on a `color-mix(... 28%, paper)`
tint of the marker colour, while `assertSeasonPairs` checked
`markerText`/`markerFill`. The gated pair was never rendered anywhere.

**After** (chose the preferred path from the review):

```css
.marker-link {
  background: var(--marker-bg, var(--color-type-aktivitaet-marker));
  border: 1px solid var(--marker-bg, var(--color-type-aktivitaet-marker));
  color: var(--marker-text, var(--color-type-aktivitaet-marker-text));
  font-weight: 900;
  text-decoration: none;
  padding: 0.1em 0.25em;
}
```

The 28% tint is gone. Border, hover underline and focus outline are preserved
(the outline moved to `--focus-color`, see §3). `EintragsKarte.astro` and all
three detail pages already set `--marker-bg`/`--marker-text` from
`--color-type-*-marker` / `--color-type-*-marker-text`; that is unchanged and is
now the rendered pair the gate checks.

### `--color-type-*-text` (`textOnPaper`) got real uses

Rather than deleting the token, it now drives two rendered things:

1. `--focus-color`, emitted in `css-vars.ts` from
   `types.aktivitaet.textOnPaper` — the derived accessible focus colour the
   review asked to keep.
2. The card and detail type badge label: `.eintrags-karte__badge { color:
   var(--card-type-text, var(--color-ink, #231f20)); }`, with
   `--card-type-text` set per entity type by `EintragsKarte.astro` and the three
   `[slug].astro` detail heroes.

So all three `-text` tokens are consumed, and the `textOnPaper/paper` gate
describes real rendered text.

### Derivation and gate now check WCAG next to APCA

Because those pairs became real text on real backgrounds, APCA alone was not
enough — axe (and WCAG 1.4.3) needs a 4.5:1 ratio for normal-size text, and
`#F1471D` only reaches 3.71:1 against white. `ensureTextOnPaper` and
`ensureMarkerPair` therefore satisfy both metrics, and `assertSeasonPairs`
asserts both:

| Pair | APCA | WCAG |
|------|------|------|
| `ink/paper` | Lc ≥ 75 | — |
| `markerText/markerFill` | Lc ≥ 60 | ≥ 4.5:1 (1.4.3) |
| `textOnPaper/paper` | Lc ≥ 45 | ≥ 4.5:1 (1.4.3) |
| focus outline vs paper | — | ≥ 3:1 (1.4.11) |

Derived tokens for all four seasons (fills from §3.2 of the spec are unchanged;
only the *marker* token, which was already derived, moves):

```
fruehling  aktivitaet  fill=#FBC707 text=#896E14 (4.88:1) marker=#FBC707/#231F20 (10.30:1)
fruehling  ressource   fill=#33BBB4 text=#2D7D7A (4.85:1) marker=#52C5C0/#231F20 ( 7.84:1)
fruehling  treffpunkt  fill=#F89A83 text=#9B6457 (4.82:1) marker=#F89A83/#231F20 ( 7.72:1)
sommer     aktivitaet  fill=#F799D1 text=#9A6383 (4.68:1) marker=#F799D1/#231F20 ( 8.10:1)
sommer     ressource   fill=#6A7D98 text=#64758E (4.69:1) marker=#64758E/#FFFFFF ( 4.69:1)
sommer     treffpunkt  fill=#A884C1 text=#826893 (4.83:1) marker=#C5AED7/#231F20 ( 8.08:1)
herbst     aktivitaet  fill=#F1471D text=#D2411D (4.65:1) marker=#D2411D/#FFFFFF ( 4.65:1)
herbst     ressource   fill=#305C13 text=#305C13 (7.88:1) marker=#305C13/#FFFFFF ( 7.88:1)
herbst     treffpunkt  fill=#F9A70D text=#9C6B15 (4.64:1) marker=#F9A70D/#231F20 ( 8.20:1)
winter     aktivitaet  fill=#EC008C text=#DC0283 (4.80:1) marker=#DC0283/#FFFFFF ( 4.80:1)
winter     ressource   fill=#2E3192 text=#2E3192 (10.66:1) marker=#2E3192/#FFFFFF (10.66:1)
winter     treffpunkt  fill=#771014 text=#771014 (11.24:1) marker=#771014/#FFFFFF (11.24:1)
```

Brand fills, badge borders, card borders and image tints keep the exact hex from
the 7.9. Designentscheide. Only the already-derived marker fill shifts, and only
for the three mid-luma cases (herbst Aktivität `#F1471D` → `#D2411D`, sommer
Ressource, winter Aktivität).

### Tests

- `test/eintrags-karte.test.ts` — asserts the `.marker-link` rule contains both
  `var(--marker-bg, ...)` as background and `var(--marker-text, ...)` as colour,
  and explicitly asserts the rule contains **no** `color-mix` and no `28%`.
- same file — asserts the hover/focus rule keeps `text-decoration: underline`
  (non-colour cue, WCAG 1.4.1) plus the outline.
- same file — asserts `EintragsKarte.astro` passes all four per-type vars.
- `test/theme-apca.test.ts` — WCAG reference values for `contrastRatio`
  (`#767676` on white ≈ 4.54:1, black on white = 21:1, symmetry), the
  `#F1471D` case that APCA alone would have accepted, and per-season/per-type
  assertions on both metrics.

## 3. Focus rings cross-season (required)

`suche.css`, `meldung.css` and `karte.css` all drew
`outline: 3px solid var(--color-type-aktivitaet, #ffd84d)` — the raw brand fill,
which is 1.57:1 against white in `fruehling` and therefore no focus indicator at
all. All outlines across `suche.css`, `meldung.css`, `karte.css`, `liste.css`
and `kopf.css` now use `var(--focus-color, #231f20)`.

`kopf.css` additionally gained a real focus outline: the nav leaf links
previously signalled focus only with a background tint shared with `:hover`.

**WCAG 1.4.11 gate.** APCA does not express the 3:1 ratio of SC 1.4.11, so
`lib/theme/contrast.ts` adds a WCAG relative-luminance / contrast-ratio helper
and `assertSeasonPairs` asserts the focus colour against paper at ≥ 3:1 in
addition to the APCA pairs. All four seasons pass (herbst `#D2411D` = 4.65:1;
lowest across all seasons is 4.64:1).

Tests: `test/theme-apca.test.ts` has a negative case (pale `#FBC707` as
`textOnPaper` throws) and a positive loop over all four seasons;
`test/remaining-surfaces-css.test.ts` scans every `outline:` declaration in all
five stylesheets and requires `var(--focus-color`, plus asserts `css-vars.ts`
emits the token.

## 4. Monochrome map pin (minor, fixed)

The fallback stroked ink with ink, and — worse — the live path did too:
`KarteSeite.astro` passed `theme.types.treffpunkt.fill` (= ink under the
monochrome fallback) as fill and `theme.neutrals.ink` as stroke, so the pin was
invisible. Verified in the mini-instance build:
`data-pin-color="#231F20" data-pin-stroke-color="#231F20"`.

Fixed on all three levels:

- `KarteSeite.astro` passes the derived, contrast-gated marker pair
  (`markerFill` as fill, `markerText` as stroke).
- `karte-client.ts` reads `--color-type-treffpunkt-marker` /
  `--color-type-treffpunkt-marker-text` instead of the raw fill and ink.
- `pin-colors.ts` hardcoded default is now ink fill on a **paper** stroke.

Result: `beispiel-stadt` (herbst) renders `#F9A70D` on `#231F20` — the same
appearance as before, now from a gated pair — and the monochrome fallback
renders `#231F20` on `#FFFFFF`.

`test/karte-pin-colors.test.ts` (the test that locked the ink stroke) and the
`test/build-diagnosis.test.ts` assertion were updated.

## 5. Centralized asset URL mapping (minor, fixed)

New `core/web/src/lib/theme/asset-url.ts` with `themeAssetUrl` /
`optionalThemeAssetUrl`. It maps only the `theme/assets/` prefix to
`{base}theme-assets/` and **preserves everything below it**, matching what
`astro.config.ts` copies verbatim. Paths outside the prefix pass through
unchanged.

Removed the three divergent implementations:

- `ThemeStyles.astro` forced `theme-assets/fonts/` + basename, which would
  flatten any other nested font path.
- `SiteKopf.astro` fell back to a basename for logos outside the prefix.
- `card.ts` had a private copy of the prefix logic.

`test/theme-asset-url.test.ts` covers nested paths, a non-default base
(`/portal/`), pass-through, and the optional/blank cases, and asserts all three
consumers import the helper and no longer contain a local `theme-assets/`
string or `.split("/").pop()`.

## 6. Foreign image guard (minor, fixed)

`bilder[].bild_url` may be an absolute remote URL, which `resolveCardImage`
would have emitted as `<img src>` — breaking acceptance criterion 1 («no
resource is loaded from a foreign host»). New `isLocalImageSrc` accepts only
relative and root-relative paths; anything with a URL scheme (`https:`, `data:`,
`javascript:`) or a protocol-relative `//host` authority is rejected and the
cascade continues to the Treffpunkt image, the category fallback, or the tint.
A Treffpunkt with only a remote image correctly yields no image (it must not
borrow a category fallback).

Tests: three new `resolveCardImage` cases (skip-to-Treffpunkt, skip-to-fallback,
skip-to-tint, plus the Treffpunkt case) and a table-driven `isLocalImageSrc`
test. `beispiel-stadt` currently carries no `bild_url`, so no build expectations
changed.

## 7. Decorative alt for category fallbacks (minor, fixed)

The generic per-category fallback image says nothing about the specific entry,
so `resolveCardImage` now returns `alt: ""` for that cascade step. The entity's
own image and the linked Treffpunkt image keep the entity title as alt text.
`test/theme-image.test.ts` asserts both.

## 8. Broken module cycle (minor, fixed)

`hex.ts` imported `absLc` from `apca-pairs.ts`, which imported `buildTypeColors`
and `parseRgb` back from `hex.ts`. The colour primitives (`parseRgb`, `toHex`,
`mixToward`) and both contrast metrics (`absLc`, `relativeLuminance`,
`contrastRatio`) now live in the leaf module `lib/theme/contrast.ts`, imported by
both. `apca-pairs.ts` imports `hex.ts` one-way for `buildTypeColors` and the
threshold constants.

`test/theme-module-graph.test.ts` pins `contrast.ts` as a leaf and walks the
whole `lib/theme` import graph for cycles, so this cannot regress.

## 9. Fallback snapshot isolation (minor, fixed)

`fallbackSnapshot` did `{ ...MONOCHROME_FALLBACK, types, instanceDir }`, so every
fallback snapshot shared one `assets` / `assets.icons` / `assets.fonts` /
`neutrals` object graph with the template and with each other. `MONOCHROME_FALLBACK`
is now deep-frozen and `fallbackSnapshot` copies each nested object per
snapshot.

`test/theme-load.test.ts` adds a mutation-isolation test (mutate one snapshot's
icons/fallbacks/fonts/neutrals, assert a second snapshot and the template are
untouched) and a deep-freeze assertion.

## 10. Split schema tests (minor, fixed)

`core/tests/transform/test_validate.py`:
`test_bilder_reject_unknown_fields_and_invalid_herkunft` conflated two rules and
would have passed if only one held. Split into
`test_bilder_reject_invalid_herkunft` (valid shape, `bild_herkunft: "scraped"`)
and `test_bilder_reject_unknown_fields` (valid enum, extra `unexpected` key).

---

## Verification

All commands run on the committed tree.

| Gate | Command | Result |
|------|---------|--------|
| Lint | `cd core/web && npm run lint` | exit 0 (24 pre-existing warnings, 0 errors) |
| Typecheck | `npm run typecheck` | exit 0 |
| Unit + integration | `npm test` | **267 passed**, 1 skipped (37 files) |
| APCA/WCAG season gate | `npm run test:apca` | **12 passed** |
| Python | `uv run --project core pytest` | **159 passed** |
| Schema split | `uv run --project core pytest core/tests/transform/test_validate.py -v` | 18 passed, both new cases named and green |
| Example build | `CHREISPLUS_INSTANCE=../beispiel-stadt npm run build` | exit 0, Pagefind indexed 9 pages |
| axe inventory | node preview + `npm run test:a11y` | **11/11 passed, zero violations** |
| No foreign hosts | `rg 'src="https?://' dist/client -g '*.html'`, `rg 'url\(https?://'` | no matches |

`test/build-beispiel.test.ts` stays skipped: it is gated behind
`CHREISPLUS_BEISPIEL_BUILD` and targets a full-instance diagnosis run, not this
slice.

Test counts moved from 264 → 267 files-green (`+3` new test files:
`theme-asset-url.test.ts`, `theme-module-graph.test.ts`, plus new cases inside
`theme-apca`, `theme-image`, `theme-load`, `eintrags-karte`,
`remaining-surfaces-css`).

## Concerns / notes for the controller

1. **Marker fill hex drift.** Three of twelve marker tokens changed value
   (herbst Aktivität `#F1471D` → `#D2411D`, sommer Ressource, winter
   Aktivität). This is the *derived* marker token, not a brand fill — §3.2 fills
   still render exactly as specified on badges, card borders and tints. But it
   is a visible change on marker links in the active season, so it deserves a
   look during the manual pass.
2. **`--focus-color` is derived from the Aktivität text token.** One focus
   colour for the whole site was the simplest way to satisfy 1.4.11 in all four
   seasons. If the product later wants per-type focus rings, the per-type
   `--color-type-*-text` tokens are already emitted and gated.
3. **Foreign image guard is silent.** A remote `bild_url` now falls through the
   cascade with no build warning. If operators are expected to supply remote
   images, the pipeline should reject or localize them upstream rather than
   having the renderer quietly drop them — worth a follow-up decision.
4. **`playwright.config.ts` does not exist** in this branch, so the review's
   "playwright.config.ts polish" item had nothing to act on. `test:a11y` relies
   on `A11Y_BASE_URL` (default `http://127.0.0.1:4321`) and an externally
   started preview; there is no `webServer` wiring. Left as a follow-up.
5. **Desktop leaf unfold** cross-browser manual check is still open, as agreed
   (controller's task after this wave).

## Left as documented follow-ups (unchanged, per instruction)

- Four Ressourcen nav labels share one href (no facet exists; product chose the
  labels).
- static-only category URLs (Node SSR deployment is binding).
- `playwright.config.ts` polish / `webServer` wiring (see concern 4).
- Housekeeping report files.
