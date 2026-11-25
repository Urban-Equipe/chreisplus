# Detail pages, variant B2

**Date:** 2026-11-11
**Status:** built 2026-11-11 (plan: `docs/superpowers/plans/2026-11-11-detailseiten-b2.md`)
**Branch / PR:** `feat/detailseiten-b2`, draft PR "Detail pages B2" (§11). All work for this spec goes there.
**Amends:** `pages/de/aktivitaet/[slug].astro`, `pages/de/treffpunkt/[slug].astro`, `styles/detail.css`, `TypeFallback.astro` (detail hero), `TreffpunktZusatzangaben.astro`, `BildNachweis.astro`, DESIGN.md (Cards → detail hero fallback; new Detail Pages section)
**Source of truth:** the Claude Design System "Chreisplus" (https://claude.ai/artifact/WQkXuUnS7brWqQDMMx3Pf9), component **Detail Page** (`components/DetailPage/README.md` + preview) and the README section "Detail Pages" (added 2026-11-11). This spec repeats its values so the work can start offline, and adds the implementation mapping and the open questions. If the two disagree, the design system wins.
**Visual reference:** Claude Design canvas "Chreis+ Detailseiten", https://claude.ai/code/artifact/f3379197-809d-41c7-817f-3008244e7009. Boards **B2 · Aktivität**, **B2 · Treffpunkt**, **B2 · Aktivität mobil**, **B2 · Treffpunkt mobil**. Board B (without "2") is the earlier version, kept as reference only. Shared parts are the boards Aktionen-Box, Organisation, Ort & Anreise.

The detail pages of Aktivität and Treffpunkt get one shared skeleton: a full-bleed banner, a title plate that overlaps it, a sidebar with the same boxes in the same place, and the map as a full-width band at the end. What differs is the strip under the title (date for Aktivität, type of place for Treffpunkt) and the main column (long description for Aktivität, collapsible facts for Treffpunkt).

The canvas uses sample data (Quartierspaziergang Hirslanden, Wahlenpark). Values below follow the design system; copy and data on the canvas are examples.

---

## 1. Goal

- Same position for everything both types share: banner, title plate, Aktionen box, Organisation box, Ort & Anreise band, source row.
- Aktivität: date and time directly under the title; the description is the main content.
- Treffpunkt: the type of place (Spielplatz, Park, Badi …) directly under the title; description and facts in collapsible sections, all closed by default.
- Banner without photo uses the logo smiley like the cards (#216), no circles, no illustration.
- DESIGN.md gets a "Detail Pages" section mirroring the design system's README section and the Detail Page card, like the existing Map and Filters sections.

## 2. Non-goals

- Ressource detail page (keeps its current layout for now)
- New data fields beyond what §8 asks to decide
- Map behaviour inside the band (stays the existing `Karte mode="locator"`)
- Agenda rendering of "Aktivitäten an diesem Ort" (keep `AgendaDayGroups` as is)

## 3. Layout

### Wide (≥ 64rem)

1. **Banner**: full-bleed, 480px high, 2px ink bottom rule. Photo `object-fit: cover`, or the fallback (§6).
2. **Content shell**: `max-width: 73rem`, gutter 24px, pulled up **−190px** over the banner.
3. **Two columns** (flex, wrap, gap 32px): main `flex: 999 1 560px`; aside `flex: 1 1 21rem; max-width: 24rem`, sticky `top: 24px`. The aside also starts on the banner.
   - Aside, top to bottom: **Aktionen**, **Organisation**.
4. **Ort & Anreise band**: full shell width, 56px below the columns.
5. **Source row**: hairline (22% ink), "Stand … · Quelle …", buttons Korrektur melden and Quellenverzeichnis (unchanged).
6. Site footer.

### Narrow (< 64rem)

Banner 260px; plate pulled up −64px, gutter 16px. One column in this order:
plate → Aktionen → main content (Aktivität: description + Weitere Infos; Treffpunkt: collapsibles + Aktivitäten an diesem Ort) → Organisation → Ort & Anreise (map 4:3 on top, info below) → source row.

## 4. Title plate

- Paper, 2px ink frame, square. Padding 28px 32px 32px (narrow 18px 18px 22px).
- **No type label, no Quartier line** above the title (both removed on purpose). The Quartier appears in Ort & Anreise. For screen readers, put a visually hidden "Aktivität: " / "Treffpunkt: " before the `h1` text.
- `h1`: Roboto Black, versal, `line-height: 0.95`, `letter-spacing: -0.02em`, `text-wrap: balance`; 3.5rem wide, 2rem narrow. Long German compounds must not overflow: `hyphens: auto` (page is `lang="de"`) plus `overflow-wrap: anywhere` as fallback.
- **Type strip** at the bottom of the plate: 2px ink top rule, type colour ground, ink content, padding 18px 32px (narrow 14px 18px). No chips/tags.
  - **Aktivität** (`--color-type-aktivitaet`): date `Do 17.09.2026` · 2px × 32px ink divider · time `18:00–20:00`. Both Black 1.5rem (narrow 1.25rem), tabular figures, `<time datetime>`. Reuses the data of today's `detail-when`.
  - **Treffpunkt** (`--color-type-treffpunkt`): pictogram 40px (narrow 32px, ink stroke, `aria-hidden`), subtype Black 1.5rem versal (narrow 1.25rem), optional qualifier in Regular ("in einer Parkanlage"). See §8.1.
  - The strip has `aria-label` "Datum und Zeit" / "Art des Treffpunkts".

## 5. Boxes and band (shared)

All framed 2px ink, paper, square, padding 20px, box heading `h2` Black 1.125rem versal.

### 5.1 Aktionen ("Merken & teilen")

- Primary button, full width, 3.5rem high, calendar icon:
  - Aktivität: **In Kalender eintragen** → `activityCalendarPath` (.ics download).
  - Treffpunkt: **Aktivitäten abonnieren** → `treffpunktCalendarPath`.
- **No explanatory caption** under the button.
- Below, a 2-column row of secondary buttons: **Hervorheben** (`HervorhebenForm compact`) and **Teilen** (existing copy-link with `aria-live` status).

### 5.2 Organisation

- **Aktivität**: `h2` "Organisiert von", organisation name Black 1.25rem, a `dl` with **Website** only (no Anmeldung row), then a 2px ink rule and a link row "Alle Aktivitäten des Vereins" with the 2.75rem arrow square. Hide the whole box when there is no organisation.
- **Treffpunkt**: no operator ("Betrieben von" is often wrong). The box holds only the link row "Weitere {Subtyp, Plural} in {Quartier}" with the arrow square. See §8.2.

### 5.3 Ort & Anreise (band)

- Wide: grid `minmax(0, 2fr) minmax(18rem, 1fr)`; map left, min-height 380px; info right with a 2px ink left rule. Narrow: map 4:3 on top, 2px ink rule, info below.
- Map: existing locator, pin in type colour with 2px ink ring, "Karte vergrössern" square button top-right, attribution bottom-left.
- Info: `h2` "Ort & Anreise"; place name Black 1.25rem (Treffpunkt name or Aktivität place); address; Quartier in Black + "Kreis N". *Changed after review (2026-11-11): no brush marker behind the Quartier on the detail pages.*
- **One** secondary button, full width: **Route planen** + external-link icon → `mapsRouteHref` (Google Maps), accessible suffix ", Google Maps, neues Fenster". No ÖV/Velo/zu Fuss buttons (Google Maps offers the mode).

## 6. Banner fallback (no photo)

Replaces `TypeFallback` circles + illustration on the detail hero. Same look as the card fallback (`card-smiley.ts`): type colour ground, the smile and plus from the logo, stroke 3 in logo units, round caps, no fill, no shadow, no illustration. Colours: `--color-type-*-smile` and `--color-type-*-plus` (already computed by contrast in `themeToCssVars`).

The banner is not 3:2, and its lower part sits under the plate and aside, so it needs its own arrangement, placed in the visible top area:

| | viewBox (`slice`) | smile `translate / rotate / scale` | plus `translate / scale` |
|---|---|---|---|
| Wide | `0 0 1440 480` | `1000 110` / `-20°` / `14` | `560 120` / `9` |
| Narrow | `0 0 390 260` | `250 66` / `-20°` / `6` | `88 70` / `4` |

Paths are the ones in `card-smiley.ts` (`SMILE_PATH`, `PLUS_PATH`). One arrangement for now; whether to vary it per entity (like the six card arrangements) is open (§8.6). Update DESIGN.md: the "detail hero keeps its circles and illustration" lines in Cards / Elevation / Image Cascade Rule no longer hold.

## 7. Type-specific main column

### 7.1 Aktivität

- Description directly under the plate, `max-width: 44rem`, padding-inline 8px: first paragraph 1.375rem/1.4, the rest 1.125rem/1.5 (`BeschreibungProse`).
- Then a secondary button **Weitere Infos auf {host}** with the external-link icon, `{host}` from the source URL (e.g. `qv-hirslanden.ch`). Replaces "Weitere Infos".

### 7.2 Treffpunkt

- **Collapsible sections**, native `<details>`, all **closed** by default, in this order: **Beschreibung**, **Ausstattung**, **Zugänglichkeit** (Öffnungszeiten and Kontakt: §8.3). Skip a section without content.
- Summary row: the **whole row** toggles; padding 16px 8px (narrow 14px 8px); `h2` Black 1.5rem versal (narrow 1.25rem); 2.75rem plus square (2px ink) on the right, becomes minus when open. **No preview line** in the summary.
- Hover (fine pointer): row fills `primary-light` (#CBE9F5), plus square fills `primary`; 180ms; none under reduced motion. Focus: 3px ink ring.
- 2px ink rules between sections and under the last one.
- Content: Beschreibung as prose (1.125rem/1.5, max 44rem). Ausstattung and Zugänglichkeit as `dl`: wide a 10rem term column, narrow stacked; terms Black 0.875rem versal; 1px 22%-ink hairlines. Ausstattung groups by Merkmal label (Spielgeräte, Elemente, Infrastruktur …) via `merkmaleForSection`. *Update 2026-11-25:* Zugänglichkeit no longer uses the `dl`; it follows the canvas row «Z · Zugänglichkeit» (rows per need with pictogram and status, «Vor Ort» facts, «Ausführlich auf …» link, missing information left out), see DESIGN.md.
- Then **Aktivitäten an diesem Ort** (existing agenda preview + "Alle Termine anzeigen", empty state "Keine Termine in den nächsten 4 Wochen.").
- Ressourcen section, if any, stays after that.

## 8. Decisions (were open questions; decided with Lars on 2026-11-11)

1. **Treffpunkt subtype.** Mapped per Quelle, no per-entry override: `stadt-zuerich-spielplaetze` → Spielplatz, `stadt-zuerich-park` → Park, `gz-zh-standorte` → Gemeinschaftszentrum, `stadt-zuerich-quartiertreff` → Quartiertreff, `stadt-zuerich-jugendtreff` → Jugendtreff (`lib/detail/treffpunkt-art.ts`). Another Quelle shows "Treffpunkt" with a pin pictogram; the strip is never hidden. No qualifier line (no data source). Each of the six has a pictogram on the 48 grid; Spielplatz is the canvas one, the others follow it.
2. **Link row target.** "Weitere Treffpunkte in {Quartier}", to the Treffpunkte map filtered by Quartier (`/de/karte/treffpunkt/quartier/{slug}/`). No subtype filter. Without a configured Quartier the box is left out.
3. **Öffnungszeiten and Kontakt.** Two more collapsibles in the same pattern. Order: Beschreibung, Öffnungszeiten, Ausstattung, Zugänglichkeit, Kontakt. `TreffpunktZusatzangaben` is replaced by `TreffpunktAbschnitte`.
4. **Range and Wiederholung.** A range reads `Do 17.09. – Sa 19.09.2026` (both years when they differ); the Wiederholung follows the time as Regular text and wraps inside the strip. Only written text is shown; a machine RRULE (`FREQ=…`) is in the .ics and is not printed.
5. **"Alle Aktivitäten des Vereins".** Hidden until a target exists. The Organisation box falls back to the source's own organisation (`og_{source}`) when the Aktivität names none.
6. *(decided in the design system: visually hidden type prefix on the `h1`, see §4)*
7. **Fallback arrangement per entity.** A hash-picked set of three (same hash as the cards): the §6 arrangement plus two variations, all in the visible top area (`lib/detail/banner-smiley.ts`).

Left open, outside these decisions: the "Karte vergrössern" button in the band (§5.3) needs a full-screen locator, which §2 keeps out of scope.

## 9. Accessibility

- WCAG AA baseline as in DESIGN.md; every action ≥ 2.75rem; 3px ink focus ring.
- `<details>`/`<summary>` keep native keyboard behaviour; the plus square is `aria-hidden`.
- External links (Route planen, Weitere Infos) carry ", neues Fenster".
- Photo credit: keep the existing `BildNachweis` (spec 2026-10-13: native `<details>`, Quelle and Lizenz), bottom-right of the photo, with the face from the design system: 28px `i` square, paper, 2px ink frame, Black "i", 2.75rem hit area, `primary` when hovered or open; the open caption sits left of the square (paper, 0.75rem). On narrow screens place it above the −64px plate overlap so the plate does not cover it.

## 10. Acceptance

- Both detail pages render the B2 structure at 1440px and 390px, matching the canvas boards.
- No overflow at 320px for long titles (test with "Quartierspaziergang Hirslanden" and a long GZ title).
- Treffpunkt: all sections closed on load; each opens by clicking anywhere on its row.
- Aktivität without photo shows the smiley banner; Treffpunkt with photo shows the photo and the `i` credit.
- Existing detail tests (`detail.test.ts`, `detail-map.test.ts`, `detail-when.test.ts`) updated; `npm run build` and `npm test` in `core/web` green.

## 11. Branch and pull request

- This spec is the first commit on branch **`feat/detailseiten-b2`** (from `main`), opened as a **draft PR** "Detail pages B2". The PR is the one place for this work: do not open a second PR.
- Claude Code: `git fetch origin && git switch feat/detailseiten-b2`. If an untracked copy of this spec is in the working tree from before the commit, remove it first, or the switch is refused.
- Add the plan as `docs/superpowers/plans/2026-11-11-detailseiten-b2.md`, then the implementation and the DESIGN.md update as further commits on the same branch, and push them there.
- Record the answers to §8 in this spec (replace each open question with the decision) in the same PR, so spec and code stay in step.
- When §10 passes, mark the PR ready for review. The PR description lists what was decided in §8 and what is left.
