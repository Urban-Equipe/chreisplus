# Plan: Detail pages B2

**Spec:** `docs/superpowers/specs/2026-11-11-detailseiten-b2-design.md`
**Branch / PR:** `feat/detailseiten-b2`, draft PR "Detail pages B2" (#225)
**Date:** 2026-11-11

## Decisions on §8 (made with Lars, 2026-11-11)

| § | Question | Decision |
|---|---|---|
| 8.1 | Treffpunkt subtype | Map per Quelle: `stadt-zuerich-spielplaetze` → Spielplatz, `stadt-zuerich-park` → Park, `gz-zh-standorte` → Gemeinschaftszentrum, `stadt-zuerich-quartiertreff` → Quartiertreff, `stadt-zuerich-jugendtreff` → Jugendtreff. No per-entry override. Unknown source → strip shows "Treffpunkt" with the generic pictogram. No qualifier line. One pictogram per subtype. |
| 8.2 | "Weitere … in {Quartier}" | Link to the Treffpunkte map filtered by Quartier, worded "Weitere Treffpunkte in {Quartier}". No subtype filter. Without a known Quartier the box is left out. |
| 8.3 | Öffnungszeiten, Kontakt | Two more collapsibles in the same pattern. Order: Beschreibung, Öffnungszeiten, Ausstattung, Zugänglichkeit, Kontakt. |
| 8.4 | Range / Wiederholung | Range as `Do 17.09. – Sa 19.09.2026`; Wiederholung as Regular text after the time, wrapping inside the strip. Only display text is shown; a machine RRULE (`FREQ=…`) is not printed. |
| 8.5 | "Alle Aktivitäten des Vereins" | Hidden until a target exists. |
| 8.7 | Banner fallback arrangement | Hash-picked set of three arrangements per entity (the §6 one plus two variations), same hash as the cards. |

## Files

### New

- `core/web/src/lib/detail/treffpunkt-art.ts`: `treffpunktArt(entity)` → `{ key, label, plural } | null` from the source map; `TREFFPUNKT_ART_ICONS` (stroke paths on a 48 grid).
- `core/web/src/lib/detail/banner-smiley.ts`: `BANNER_ARRANGEMENTS` (wide and narrow per entry), `bannerSmileyLayout(id)` (reuses the card hash), `bannerSmileySvg(layout, size)`.
- `core/web/src/lib/detail/strip-date.ts`: `stripDate(start, ende)` → `{ date, dateIso, endDate?, endIso?, time? }` in the short form `Do 17.09.2026`, a range as `Do 17.09. – Sa 19.09.2026`; `wiederholungText(raw)` (null for an RRULE).
- `core/web/src/components/DetailBanner.astro`: banner with photo + `BildNachweis`, or the smiley fallback (two SVGs, wide and narrow, swapped by media query).
- `core/web/src/components/DetailAktionen.astro`: the "Merken & teilen" box (primary calendar button, Hervorheben and Teilen).
- `core/web/src/components/DetailOrtBand.astro`: the Ort & Anreise band (locator map, place, address, Quartier brush + Kreis, Route planen).
- `core/web/src/components/DetailQuellenZeile.astro`: the source row (Stand · Quelle, Korrektur melden, Quellenverzeichnis).
- `core/web/src/components/TreffpunktAbschnitte.astro`: the collapsible sections (replaces `TreffpunktZusatzangaben` on the page).
- `core/web/src/styles/detail-b2.css`: everything new, under `.detail-b2`.
- Tests: `core/web/test/detail-b2.test.ts` (unit: subtype, strip date, banner smiley, link row; build: structure of both pages).

### Changed

- `pages/de/aktivitaet/[slug].astro`, `pages/de/treffpunkt/[slug].astro`: new skeleton.
- `BildNachweis.astro` + its CSS: the `i` face from the design system (28px square, 2.75rem hit area, caption left of the square).
- `TreffpunktZusatzangaben.astro`: removed (its content moves into `TreffpunktAbschnitte`).
- `styles/detail.css`: drop the rules only the old Aktivität/Treffpunkt layout used (when-rail, `aktivitaet__*`, `treffpunkt__*`, `detail-zusatz*`); keep what the Ressource page and shared parts use.
- `TypeFallback.astro`: kept for the Ressource detail page only (non-goal §2); comment updated.
- Tests `detail.test.ts`, `detail-map.test.ts`, `detail-when.test.ts`: follow the new markup.
- `DESIGN.md`: new "Detail Pages" section; Cards / Elevation / Image Cascade Rule lines about the detail hero; when-rail and share-tools sections replaced.
- Spec: §8 answers recorded.

## Steps

1. Pure helpers + unit tests (subtype map, strip date, banner smiley).
2. Shared components (banner, Aktionen, Ort band, source row) + `detail-b2.css`.
3. Aktivität page on the new skeleton.
4. Treffpunkt page with the collapsibles.
5. `BildNachweis` face.
6. Remove dead CSS / component, update existing tests.
7. DESIGN.md + spec §8.
8. `npm test`, `npm run build`; check 1440 / 390 / 320px in the browser against the canvas boards.
9. Push; update the PR description; mark ready when §10 passes.

## Notes

- Ressource detail page keeps its layout and `TypeFallback` (circles); DESIGN.md says so.
- Wiederholung values are mostly German display text ("montags 10:15–11:15"); an RRULE is already in the .ics, so the strip skips it rather than print `FREQ=…`.
