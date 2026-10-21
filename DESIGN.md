---
name: Chreis+
description: Quiet seasonal atlas for sociocultural Treffpunkte, Aktivitäten, and Ressourcen — content animates a tidy, mobile-first surface.
colors:
  ink: "#231F20"
  paper: "#FFFFFF"
  muted: "#A7A5A6"
  brand-logo: "#48BDE8"
  standard-aktivitaet: "#E84F0E"
  standard-ressource: "#077782"
  standard-treffpunkt: "#6D3783"
  fruehling-1: "#F7B096"
  fruehling-2: "#F5B4D2"
  fruehling-3: "#C2DCAF"
  sommer-1: "#4ABFD8"
  sommer-2: "#B396C2"
  sommer-3: "#FFF69B"
  herbst-1: "#C22E0C"
  herbst-2: "#592D00"
  herbst-3: "#F9B001"
  winter-1: "#0C563D"
  winter-2: "#312682"
  winter-3: "#E4017E"
typography:
  display:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "normal"
  headline:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 900
    lineHeight: 1.2
    letterSpacing: "normal"
  title:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "normal"
  body:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "normal"
  label:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 900
    lineHeight: 1.2
    letterSpacing: "normal"
  tertiary:
    fontFamily: "Roboto, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "normal"
rounded:
  none: "0"
  circle: "50%"
spacing:
  2xs: "0.25rem"
  xs: "0.35rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
  2xl: "2rem"
  touch: "2.75rem"
components:
  button-primary:
    backgroundColor: "var(--color-season-1)"
    textColor: "var(--color-season-1-on)"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.55rem 1rem"
    height: "{spacing.touch}"
  button-primary-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.55rem 1rem"
    height: "{spacing.touch}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.55rem 1rem"
    height: "{spacing.touch}"
  button-secondary-hover:
    backgroundColor: "var(--color-season-1)"
    textColor: "var(--color-season-1-on)"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.55rem 1rem"
    height: "{spacing.touch}"
  button-tertiary:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.tertiary}"
    padding: "0.2rem 0"
    height: "{spacing.touch}"
  input-search:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0.55rem 0.75rem"
    height: "{spacing.touch}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0.65rem 0.75rem"
    height: "{spacing.touch}"
  marker-link:
    backgroundColor: "color-mix(in srgb, var(--color-type-aktivitaet-marker) 40%, transparent)"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "0.05em 0.22em 0.08em"
  category-chip:
    backgroundColor: "var(--color-type-aktivitaet-marker)"
    textColor: "var(--color-type-aktivitaet-marker-text)"
    rounded: "{rounded.circle}"
    width: "44px"
    height: "44px"
  ansicht-current:
    backgroundColor: "var(--color-season-2)"
    textColor: "var(--color-season-2-on)"
    rounded: "{rounded.none}"
    height: "{spacing.touch}"
    padding: "0.35rem 0.8rem"
  option:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.35rem 0.7rem"
  option-checked:
    backgroundColor: "var(--color-season-2)"
    textColor: "var(--color-season-2-on)"
    rounded: "{rounded.none}"
    padding: "0.35rem 0.7rem"
---

# Design System: Chreis+

## Overview

**Creative North Star: "Quiet Seasonal Atlas"**

Visual authority is the [Designkonzept](https://app.notion.com/p/3d46f6354c4d808e81eaff6150b6bdaf) (Stand 7. September 2026; consulted 2026-09-10). Closed 7.9. Entscheide plus the shipped `theme.yml` / CSS win over desktop mockups on that page. Mockups that contradict those Entscheide are not the system and are not to be rebuilt.

The surface stays quiet and tidy: ink on paper, hairline rules, no drop shadows at rest, no decorative chrome. The one lift is the Eintrags-Karte hover (see Cards / Containers). Life comes from the listings — photos, titles, places, times, and the marker-link to each source. Standard colours belong to the three public entity types (Aktivität · Ressource · Treffpunkt) and stay the same all year. Each season adds a three-colour palette for carousel, hero bubbles, hero markers, buttons, and other emphasis. Categories stay recognisable through stable icons, not hue. The public name is Chreis+; the wordmark is two-line **chreis / plus**.

Hierarchy is mobile-first. Desktop mockups (mega-menu, three-column tile grid, FILTER dropdowns) are historical comps, not the layout contract. The shipped header is three type overview links; cards stack to one column on a narrow viewport; Liste / Karte / Agenda switch through an icon segmented control. Roboto Regular and Black are self-hosted. Nothing is loaded from a foreign host.

**Key Characteristics:**
- Quiet paper surface; content supplies the energy
- Standard colour = entity type, all year; seasonal palette = everything else
- Neutrals (`ink`, paper, muted) never change with the season
- Two-cut Roboto only (Regular 400 + Black 900); HL1 all-caps, HL2 lowercase
- Marker-link on every card and detail; hover/focus always has a non-colour cue
- Rectangular controls and 2.75rem touch targets; circles are category chips, the highlight step/play controls, and the highlight position bubbles
- WCAG 2.2 AA + APCA gated per season

## Colors

Standard type fills stay put all year. Each season ships three colours, left to right in the palette. Build emits the standards as `--color-type-*` and only the **active season** as `--color-season-1`, `--color-season-2`, `--color-season-3` (plus `-on` for text on the fill and `-text` for text on paper). Changing season is an operator rebuild, not an end-user toggle. Derived pairs meet APCA (Lc ≥ 45 text-on-paper, Lc ≥ 60 text-on-fill) and WCAG 2.2 contrast (4.5:1 text, 3:1 non-text). `--focus-color` is `--color-season-1-text`.

### Standard

Year-round type identity: header rules and arrows, current type label, card ground when there is no photo (under the season circles), category icon colour and inverse chip fill, card markers, map pins, the Aktivität when-box, agenda day rules.

| Type | Fill |
| --- | --- |
| Aktivität | `{colors.standard-aktivitaet}` |
| Ressource | `{colors.standard-ressource}` |
| Treffpunkt | `{colors.standard-treffpunkt}` |

### Seasonal

Colour 1 is the action colour: buttons and focus. Colour 2 marks the current choice (Ansicht, time filter, agenda dial, selected day, checked options, the active carousel dot, the detail meta panel). Colour 3 marks emphasis that is not a button (hero and start-title markers, Ansicht and date frames, the map control frame, and the Eintrags-Karte hover: offset shadow and arrow fill). Start-page text selection uses colour 3’s paper-readable text token so a light swatch stays visible. Colours 1–3 still cycle across carousel slides, hero bubbles, and the three circles on card fallbacks without a photo. Text on a light swatch stays ink; text on a dark swatch is paper.

| Season | 1 | 2 | 3 |
| --- | --- | --- | --- |
| Frühling | `{colors.fruehling-1}` | `{colors.fruehling-2}` | `{colors.fruehling-3}` |
| Sommer | `{colors.sommer-1}` | `{colors.sommer-2}` | `{colors.sommer-3}` |
| Herbst | `{colors.herbst-1}` | `{colors.herbst-2}` | `{colors.herbst-3}` |
| Winter | `{colors.winter-1}` | `{colors.winter-2}` | `{colors.winter-3}` |

Instances currently set `active_season: herbst`. Organisation is not a typed colour.

### Secondary

- **Brand logo accent** (`{colors.brand-logo}`): instance `brand.logo_accent`, CSS `--color-brand-logo`. Tints the wordmark mascot mask on the home/untyped header. On a typed page the same mask uses the active type fill instead. Designkonzept specifies mascot circle `#80D6F7`; the shipped token is `{colors.brand-logo}` — do not mix the two.

### Neutral

- **Ink** (`{colors.ink}`): body text, wordmark, borders, the 2px frame on every action button, the primary hover fill, current Ansicht segment. Not pure `#000000`.
- **Paper** (`{colors.paper}`): page background and inverted text on ink fills.
- **Muted** (`{colors.muted}`): season-stable grey for hairline mixes, map canvas wash, and placeholder badge fills. Not a type colour.

### Named Rules

**The Type-Colour Channel Rule.** Standard colour carries entity type (Aktivität · Ressource · Treffpunkt) and does not change with the season. Categories are never hue-coded.

**The Combo Identity Rule.** Combo identity is standard type colour + category icon.

**The Season-Stable Neutrals Rule.** Ink `{colors.ink}`, paper white, and muted grey do not change with the season. The three seasonal colours do.

## Typography

**Display Font:** Roboto Black 900 (self-hosted `woff2`, `font-display: swap`; fallback `system-ui, sans-serif`)
**Body Font:** Roboto Regular 400 (same family, same host)
**Label/Mono Font:** none — labels are Roboto Black at smaller size

**Character:** One grotesque, two cuts. Weight plus casing carry hierarchy so the surface stays quiet; there is no serif contrast and no size-spectacle display face.

`@font-face` ships only weights 400 and 900. Do not introduce Regular Italic, Medium, or Bold files. CSS `font-weight: 700` on detail `<dt>` is a local defect, not a third cut.

### Hierarchy

- **Display / HL1** (Black 900, about 1.125rem in the header, uppercase, line-height 0.95): type-group titles (Aktivitäten, Ressourcen, Treffpunkte). Browse page headings are visually hidden (the agenda hub keeps a visible Agenda `h1`). Card titles use the same cut and casing without a separate size token (browser heading size + `line-height: 0.95`).
- **Headline / HL2** (Black 900, lowercase): nav category items (essen, machen, lernen, spielen, treffen) and other subheads. Distinguish from HL1 by casing, not by inventing a serif or a third weight.
- **Title** (Black 900, uppercase, line-height 0.95): Eintrags-Karte titles linking to detail.
- **Body** (Regular 400, sentence case, 1rem / 1.4): descriptions, addresses, times, form copy. Nested detail prose max inline size 48rem; page chrome stays 90rem.
- **Label** (Black 900, 0.875rem): search field label, Suche typeline, header “Zur Suchseite”, compact meta. Map attribution is Regular 0.75rem, not a new family.

Wordmark (Designkonzept): two-line **chreis / plus**, Roboto Black 900, lowercase, ink. The shipped header uses a raster wordmark plus an accent mask; the CSS fallback is a single-line `chreisplus` at 1.5rem Black lowercase — prefer the two-line lockup when drawing the mark in new surfaces.

### Named Rules

**The Two-Cut Roboto Rule.** Only self-hosted Roboto Regular and Black. No Google Fonts, no serif, no extra weights.

**The Case Hierarchy Rule.** HL1 = Black ALL CAPS; HL2 = Black lowercase; body = Regular sentence case; tile subpoints lowercase Regular. Do not fake hierarchy with a second family.

## Layout

Mobile-first. Logo and search sit above three stacked type overview links. Below 40rem, listing cards are one column; from 40rem to 64rem, two columns; from 64rem, three columns. From 64rem the header becomes a five-column grid: wordmark, three type columns (subgrid when supported), search. That desktop row is three overview links, not an accordion and not a mega-menu.

Page chrome shares one column: `.page-shell--wide` and `.page-shell--diagnose` both use `--content-max-inline` (90rem) with `max-inline-size: min(var(--content-max-inline), 100% - 2rem)` and shell padding `clamp(1rem, 3vw, 1.5rem)`. Browse hubs, Diagnose, Danke/Fehler, 404, Abo, and Quelle-melden sit in that column so header, body, and footer align at every viewport. Nested `.page-shell--detail-prose` (`--detail-prose-max-inline`: 48rem) is the reading measure on entity detail pages and on Rechtliches, Open Data, and Quellenverzeichnis (wide outer shell, 48rem inner column). It is not a page-level main shell. That nested column is `inline-size: 100%` capped at 48rem, plus `--detail-when-inline` (9rem) and 1rem when `.detail-when` is present. Sparse blocks such as the detail locator map fill the same measure as the hero prose and do not shrink-wrap to the canvas. Aktivität detail hangs a 15rem when-box over the hero from a 9rem left column; below 64rem the box is a full-width bar under the image. From 64rem, Treffpunkt detail widens the nested shell by `--detail-meta-inline` (14rem) and 1rem so the share tools sit beside the title; the locator map spans that full frame. Below 64rem those tools stack above the map. Aktivität detail uses its own shell: when-rail, 48rem copy, and the same 14rem share column.

Rhythm is a 0.25rem-based stack: 0.25 / 0.35 / 0.5 / 0.75 / 1 / 1.5 / 2rem, with header block-end `clamp(1.5rem, 4vw, 3rem)` and card grid gap `clamp(1.25rem, 2.4vw, 2rem)`. Interactive hits are at least 2.75rem (44px). Filter state is URL-native. The current header type group uses type-colour text (`--color-type-*-text`) on paper, with no fill; FilterBar holds icon categories, time links, and a native quartier `<details>` overlay. Liste / Karte / Agenda share the same filter dialect and switch via `AnsichtNav`.

Public UI language is German (`de`). Do not add locales in chrome.

Below 52rem, the Kreis landing stylesheet sets the highlight carousel’s block-start margin to 0.75rem and its block-start padding to 0 so the carousel sits closer to the hero. Do not promote that tightening into start-page spacing.

### Named Rules

**The Mobile-First Rule.** Design the narrow viewport first. Do not treat desktop mockup mega-menu, three-column-only tiles, or FILTER dropdowns as the system.

**The Shared Chrome Column Rule.** Page mains use the 90rem / `100% - 2rem` shell. Do not give Diagnose, Danke, or other full-page mains a narrower cap. Keep 48rem for nested prose on entity detail and on Rechtliches / Open Data / Quellenverzeichnis, and let that nested shell fill its max (`inline-size: 100%`) so maps and other sparse blocks match the reading measure. Widen that nested shell for the Aktivität when-rail and the Treffpunkt share column, never by shrinking the 48rem copy.

**The Touch-44 Rule.** Controls, nav rows, chips, and Ansicht segments are at least 2.75rem in the hit axis.

**The When-Leads Rule.** On Aktivität detail, the clock span is the primary when-signal: Roboto Black 1.125rem, left of the description, never inside the copy shell. Calendar date is Regular 0.875rem under the clock. Recurrence stays in that rail; when there is no start/end clock it takes the Black treatment.

## Elevation & Depth

Flat paper at rest. No blurred or rest-state `box-shadow`. The two exceptions: the Eintrags-Karte hover face (a hard 8px offset in `--color-season-3`, no blur) and the season circles on the start page and on card fallbacks (`0 0.22rem 0.3rem`, 28% ink). Depth is a 1px hairline mixed from ink (about 18–36% into transparent) or a 4px solid type-colour underline on HL1 and desktop type titles. Type fill appears as the full-bleed media ground when there is no photo, under three season circles and the category illustration. Marker-links are highlighter slabs, not lifted pills. Map canvas is a muted wash with a square frame, not a floating card.

### Named Rules

**The Flat Paper Rule.** Surfaces stay flat at rest. Do not add offset drop shadows, except the Eintrags-Karte hover face. Hairlines, type underlines and the 2px ink card frame are the structural edges.

## Shapes

Cards and media are square-cornered. Controls, inputs, buttons, overlays, map chrome, and option chips are rectangles (`border-radius: 0`). Circles are category identity chips (44×44), the highlight step/play controls (2.75rem, 2px ink border), and the highlight position bubbles. The current bubble widens and stays fully rounded. Do not mix cut-corners, split-radius search, or a global 8px Material radius onto cards.

### Named Rules

**The Sharp Geometry Rule.** Every chrome element is a rectangle or a full circle. Circles are category icon chips, the highlight step/play controls, and the highlight position bubbles (the current bubble widens). No hybrid forms (cut-corner or mixed radii).

## Components

Ink-framed controls: the season’s first colour fills action buttons inside a 2px ink frame. Type colour appears on identity (nav underline, card tint, marker, chips), never as a button style.

### Buttons

Action controls use the active season’s first colour as fill, framed in ink. “Black” is `{colors.ink}`, never `#000000`, and stays the text, frame and hairline colour. The button border is a 2px `{colors.ink}` frame on every face, so the swap does not move the box and the edge stays visible in every season. Light seasons (Frühling, Sommer) use ink text on the fill; dark seasons (Herbst, Winter) use paper — always `--color-season-1-on`. Fill and content cross-fade together: `background-color`, `color`, and `border-color`, 180ms `ease` — the same timing as the highlight carousel controls. `prefers-reduced-motion: reduce` sets `transition: none`. Disabled stays on the rest face (`opacity: 1`, no hover invert).

- **Shape:** square (`border-radius: 0`), min-height 2.75rem, padding about 0.55rem 1rem, Black 900. Highlight step and play are 2.75rem circles with the same 2px ink border.
- **Primary (rest):** season-1 fill, `--color-season-1-on` content. Weiter, Suchen, Aktivitäten anzeigen, Treffpunkte anzeigen, Weitere Infos, Meldung submit, Mail-Abo submit, Hervorheben submit.
- **Primary (hover):** ink fill, paper content, ink border.
- **Secondary (rest):** paper fill, ink content, ink border. Mehr anzeigen, carousel step and play, the mobile menu control (its open face and motion: Navigation), Route, and the activity icon tools (calendar, copy link, compact Hervorheben).
- **Secondary (hover):** season-1 fill, `--color-season-1-on` content, ink border. The open menu control keeps that filled face.
- **Tertiary (Kreis landing only):** “Kreis wechseln”, the `<details class="kreis-switch">` summary. No border, transparent background, ink text `{colors.ink}`, Roboto Regular 400 at 0.875rem (`{typography.tertiary}`) with `font-style: italic`. Not Black 900, and not an italic font file. No underline at rest. Hover underlines only (`text-underline-offset: 0.18em`) and does not invert to an ink fill. Focus stays the 3px `--focus-color` outline, offset 2px. Min block size 2.75rem keeps the touch target; there is no visible box. The start-page chooser stays primary: “Was läuft im”, the native select, and the NavArrow submit (accessible name Weiter) remain primary buttons. Do not restyle that control as tertiary. Open, the same select and Weiter sit on the paper panel under the label.
- **Focus:** `:focus-visible` is a 3px `--focus-color` outline, offset 2px. On the highlight slide, step, play, and Mehr anzeigen use the ink/paper double ring so the ring stays visible on type colour.
- **Not this pair:** text links (ink, underline 0.12em / offset 0.16em), including Quellenverzeichnis, category chips, Ansicht segments, filter chips, and agenda dots.

**The Ink Frame Rule.** Every action button keeps its 2px ink frame on every face, in every season. Frühling and Sommer fills stay under 3:1 against paper, so the frame, not the fill, carries the edge; that is what lets any season colour sit on a button without losing it on white. Text on the fill is always `--color-season-1-on` (≥ 4.5:1 for all four seasons).

### Chips

- **Category icon chip:** 44×44 circle on the card media: paper fill, 2px ring and icon in the type's paper-readable tone (`--color-type-*-text`), on photo and fallback alike, so the chip never melts into the type ground. Masked instance SVG at 36px, or a stroke fallback asterisk. Label is visually hidden; `title` may remain on the markup for the accessible name fallback but is not a hover tooltip on listing cards because the detail hit-target covers the media. Not hue-coded by category.
- **Option chip:** paper fill, 1px ink border, square corners; checked = ink fill / paper text (Abo frequency, Meldung options).
- **Eigenschaften placeholder:** muted-on-paper rectangle, 0.8125rem Black, 1px ink-mix border — style only, no live `eigenschaften` data.

### Cards / Containers

The Eintrags-Karte (`EntryCard.astro`). Decided 2026-10-21 as variant C of the canvas “Chreis.plus Entry Card”.

- **Corner Style:** square; media `aspect-ratio: 3 / 2`, `object-fit: cover`, `overflow: hidden`.
- **Frame:** 2px ink border on all four faces, paper fill. A 2px ink rule separates media and body. Cards in one grid row stretch to the same height (`align-items: stretch`); the footer row sits at the bottom.
- **Body:** padding 1rem, stack gap 0.5rem. Black uppercase title (detail link, `line-height: 0.95`, `text-wrap: balance`), optional Regular description, then a footer row: the marker-link (see Marker-link) on the left, the arrow square on the right. Category text and times are not in the body.
- **Arrow square:** 2.75rem, 2px ink frame, paper fill, ink right-arrow (3px stroke, square caps). Decorative (`aria-hidden`); the title link stays the hit target.
- **Chips and time box:** category icon chips inset 0.75rem from the media top-left (see Chips). On Agenda and on Treffpunkt related Aktivitäten, occurrence start/end clock times sit in a small square box on the media (top-right): paper fill, ink text, 2px ink border. Liste, Karte, Ressourcen, and Treffpunkt cards have no time box.
- **Fallback (no photo):** type fill as the ground, three circles in the active season colours, the category illustration masked in paper on top, chips above. Circle diameters at a 23rem card: 150 / 96 / 58px (scale them with the media). Each circle carries the circle shadow (`0 0.22rem 0.3rem`, 28% ink).
  - **Colour per type:** sort `--color-season-1…3` by WCAG contrast against the card's type fill. The largest circle takes the highest-contrast colour, the middle one the next, the smallest the lowest. Compute it from the tokens; do not keep a lookup table, so a theme change follows.
  - **Placement per entity:** pick one of two layouts from a stable hash of the entity id, like `pickIllustrationPath`. Layout A: large top-right, middle bottom-left, small bottom-right. Layout B: large bottom-left, middle top-right, small top-centre.
  - **Known limits (accepted, decorative):** Winter on Treffpunkt reaches only about 1.8:1 for its best circle; the smallest circle can fall to about 1.0–1.2:1 (Herbst on Ressource, Winter on Treffpunkt).
- **Hover (fine pointer):** the card moves `translate(-4px, -4px)` and gets `box-shadow: 8px 8px 0 0 var(--color-season-3)` (hard, no blur). The arrow square fills with `--color-season-3` and the arrow takes `--color-season-3-on`. A photo scales to 1.04. On a fallback the circles drift apart (large `translate(-12px, 10px)`, middle `translate(12px, -10px)`, small `translate(-8px, -12px) scale(1.15)`; mirrored for layout B) and the illustration scales to 1.04. The title is not underlined.
- **Timing:** translate, shadow and arrow 180ms `ease`; photo zoom 320ms `ease`; circles and illustration 420ms `cubic-bezier(0.3, 0.7, 0.2, 1)`.
- **Focus:** `:focus-visible` on the title link draws a 3px `--focus-color` outline, offset 2px, around the whole card (`:has(a:focus-visible)`). No movement.
- **Reduced motion:** `prefers-reduced-motion: reduce` drops every transition, translate and scale. Hover still swaps the shadow and the arrow fill.
- **Hit target:** the title link stretches across the article to open detail; the marker-link stays a separate layer above that overlay. Do not wrap the article in `<a>`.

**The Card Hover Colour Rule.** The card hover uses `--color-season-3`, never season-1: season-1 is the button colour, and a card must not read as a button. In Sommer, season-3 (`{colors.sommer-3}`) is nearly invisible on paper (about 1.1:1); the ink frame and the filled arrow carry the hover there, as the Ink Frame Rule does for buttons.

**The Image Cascade Rule.** Treffpunkt: operator photo, no fallback required. Aktivität: source → Treffpunkt photo → the type-colour fallback with season circles and category illustration. Ressource: no image — always that fallback. Two-letter oversized graphics are dropped.

### Inputs / Fields

- **Style:** paper fill, ink border (2px on search, 1px on Abo/Meldung), square corners, min-height 2.75rem.
- **Focus:** 3px `--focus-color` outline, offset 2px.
- **Error / Disabled:** no separate visual error token in 2.9 chrome; keep ink/paper and the outline.

### Navigation

- **Portal header:** three overview links — Aktivitäten, Ressourcen, Treffpunkte. Labels are HL1 (Black, CSS uppercase), ink, with a type-colour right-arrow. Each whole row is the type overview (`site-header__group`): Aktivitäten open Agenda, Ressourcen open Liste, Treffpunkte open Karte. The current type (`site-header__group--current`) keeps paper behind it: label and arrow use the APCA type-on-paper token (`--color-type-*-text` / `--group-text`). A 1px ink-mix hairline runs the content width at the logo/title baseline; the 4px type-colour rule hangs from that hairline (top edge flush with it) on every group. Type colour is the title rule, the arrow, and the current group’s label — inactive labels stay ink. There is no category drawer. Hover (fine pointer) and `:focus-visible` play a one-shot 1s ease recoil on the arrow (`translateX` −0.5rem then −0.25rem, then rest — the Stadt Zürich CTA bounce); `prefers-reduced-motion: reduce` skips it. **Rule states** (decided 2026-10-21, variant B of the canvas row “Hover und Aktiv-Zustand der Bereiche”): at rest the type rule is 4px. On hover (fine pointer) and `:focus-visible` it thickens to 10px, growing upward toward the label while its bottom edge stays put, drawn as a 10px rule at `scaleY(0.4)` that scales to 1 from `transform-origin: bottom` in 180ms `ease`. The label stays ink; the arrow recoil plays as before. The current group keeps the 10px rule permanently and its label and arrow take `--color-type-*-text`. Focus adds the 3px `--focus-color` outline. `prefers-reduced-motion: reduce`: no transition and no recoil, the thickness still swaps. The mobile menu groups use the same three states; on touch the current group is the one that matters. Rejected on the same canvas: a type-colour fill rising behind the label, the marker brush behind the label, and dimming the non-current groups. Below `64rem` the groups collapse into a menu on the logo row: a 2.75rem ink-framed control with three ink bars. The wordmark shrinks to `8.5rem` so the control shares that row. Search sits at the top of the open menu; a language switcher, when one exists, is the next child of `.site-menu__tools`. Desktop is the three-column type row plus the search control in column 5 (see Desktop search). On Kreis landing pages only, “Kreis wechseln” is slotted into the header as `slot="kreis"` inside `.site-header__kreis`. It is not on the start page. From 64rem it sits under the logo (grid column 1, row 2). Below 64rem it sits under the hamburger (grid column 2, row 2, end-aligned). Opening it shows the existing Kreis select and Weiter, absolutely positioned under the label on a paper background. Closed, the select is hidden.
- **Mobile menu motion:** decided 2026-10-21 (canvas “Chreis.Plus · Header & Footer”, artboard “Final · Kreuz A + Kreis C”). The menu control turns from three bars into a cross in two beats: the outer bars slide onto the middle bar (160ms), the middle bar drops out, then the two remaining bars rotate to ±45° (160ms), both `cubic-bezier(0.4, 0, 0.2, 1)`. Closing runs the same beats backwards: rotate back first, then spread. The face cross-fades to the secondary hover face (season-1 fill, `--color-season-1-on` bars) in 180ms and keeps it while open. The panel opens as a circle growing from the control’s centre (`clip-path: circle()`, 520ms `cubic-bezier(0.5, 0, 0.2, 1)`) and closes by shrinking back into it (300ms `cubic-bezier(0.4, 0, 1, 1)`); `visibility` flips only after the close. Inside, the three type groups rise 24px and fade in, staggered at 140 / 190 / 240ms (360ms `cubic-bezier(0.16, 1, 0.3, 1)`), and each 4px type rule draws in from the left (`scaleX`, 320ms, starting 100ms after its group). `prefers-reduced-motion: reduce`: no morph, circle or stagger; the bars swap to the cross and the panel shows at once.
- **Mobile menu order:** unchanged: search, then Kreis, then the three type groups pushed to the bottom of the panel (thumb zone). **Search filters in the menu** (decided 2026-10-21, variant B of the canvas row “Mobile · Suchfilter im Menü”): the same “Nur in” options as on desktop — Allem, Aktivitäten, Ressourcen, Treffpunkte — sit in one row directly under the search field. The row is hidden when the menu opens and appears only when the search field receives focus (tap or keyboard). It hides again when focus leaves the field and the options together while the field is empty; with text in the field it stays. Tapping an option does not count as leaving (the option keeps focus in the field via `pointerdown` `preventDefault`), and Tab from the field into the options keeps the row open. The chosen option is kept for the next reveal. Closing the menu always hides the row. Reveal: the row opens from 0 to its height (`grid-template-rows: 0fr → 1fr`, 240ms `cubic-bezier(0.16, 1, 0.3, 1)`), the options fade in and drop 8px into place, staggered 40ms each. The row scrolls sideways (`overflow-x: auto`, no visible scrollbar) and bleeds to the right edge of the screen so a cut-off option signals more. Options: 2.75rem high, 2px ink frame, 0.875rem Black uppercase, no wrap, a 4px inset bottom rule in the type colour (ink for Allem); the pressed one (`aria-pressed="true"`) takes season-2 fill with `--color-season-2-on`. The group is a `<fieldset>` with a visually hidden legend “Nur in”. Reduced motion: the row shows at once. Considered and set aside on 2026-10-21: groups directly under the logo, and a permanent type bar at the bottom of the viewport.
- **Desktop search:** decided 2026-10-21 (variant B2 on the same canvas). Column 5 of the header row holds an icon-only control, 2.75rem wide: the search glass (24px, 2.4px stroke) in ink, no frame and no fill. It sits on the hairline like the type groups: glyph bottom-aligned with 6px padding below, and a 4px ink rule under it hangs from the hairline with the same geometry as the type rules. It is the one unframed icon control, an exception to the Ink Frame Rule, because it belongs to the nav row, not to the button set. Accessible name “Suche”, `aria-expanded`, `aria-controls` pointing at the panel. Hover (fine pointer) and open: glyph and rule take `--color-season-1-text`; open, the glass becomes a cross. Colour cross-fade 180ms. The panel is a full-width paper band directly under the hairline, laid over the page (it does not push content down), with a 2px ink bottom rule. It opens top-down (`clip-path: inset()`, 320ms `cubic-bezier(0.16, 1, 0.3, 1)`). Inside, at `page-shell--wide`: the label “Suche in Chreisplus” (0.875rem Black), a 4.5rem field (2px ink frame, 2rem Black) joined to a primary “Suchen” button of the same height, then a “Nur in” row of option buttons: Allem, Aktivitäten, Ressourcen, Treffpunkte. Each is 2.75rem high with a 2px ink frame, Black uppercase, and a 4px inset bottom rule in its type colour (ink for Allem). The pressed one (`aria-pressed="true"`) takes season-2 fill with `--color-season-2-on` text. The control and Escape close the panel, and focus returns to the control. Reduced motion: no clip animation. The language switcher, when it exists, sits left of the search control in the same column.
- **Menu control element:** decided 2026-10-21: the mobile menu control is a real `<button type="button" aria-expanded aria-controls="site-menu-panel">`, accessible name “Menü”, toggled by `site-header-client.ts`, which also drives the motion above. It replaces the hidden checkbox plus label, which screen readers announce as a checkbox instead of “button, expanded”. Escape closes the menu and returns focus to the control. The shipped code still uses the checkbox until this is built.
- **Category links:** live in FilterBar, not the header. HL2 lowercase from instance `kategorien.yml` (essen, machen, lernen, spielen, treffen when present). Hover/focus: muted wash + focus outline. Same mounts as the type overviews (Agenda for Aktivitäten, Karte for Treffpunkte, Liste for Ressourcen).
- **AnsichtNav:** icon segmented control (Liste, Karte, Agenda) with a 2px ink frame, square outer corners, 2.75rem segments. Current page is ink fill / paper icon; others are paper with a 10% ink hover wash. Visible names are visually hidden; `title` + accessible name remain. This is the shipped view switch. On Aktivität Agenda and Karte, below `64rem` that control sits in the header between the wordmark and the menu; each segment is the same 2.75rem square as the menu control. From `64rem` it stays in FilterBar. The switch is hidden while the mobile menu is open.
- **Agenda day rail:** seven weekday links above remaining day sections, sticky at `top: 0`, paper background, 1px ink-mix hairline. Prev/next week controls flank the seven slots (prev disabled on the current day; path `von/YYYY-MM-DD` for later weeks, never before today). Desktop (`64rem+`): `Montag, 12.5.` Below: `MO` stacked over `12.5.` FilterBar on Agenda has a native date input (`min` = today); choosing a date loads the seven days starting there. Ink/paper interpolating dial (one slot, clipped inverted labels). Drag the dial to scrub the week (instant scroll, no text selection); uncovered days stay real hash links with smooth scroll except when `prefers-reduced-motion: reduce`. `user-select: none` on the rail and on the page while the dial is held. Not type-colour. No pill, no shadow.
- **Filter chrome:** wrapping FilterBar (`AnsichtNav`, category icon chips, time links, quartier `<details>` overlay). Inactive chips use type-text (or ink) on paper; selected chips use type fill + marker-text. The HL2 name sits under each icon. On Karte and Agenda at every width, the chips leave that row and sit in a paper bar just above the footer (1px ink-mix hairline, no shadow), under the small title “Was möchtest du tun?”. The title and the names are ink; the chips stay type-coloured. The bar is sticky to the bottom of the viewport until that resting place, and it is the last control before the footer, so tab order is the filters, then the listings, then the bar. An open Kreis/Quartier list paints above the bar. Liste keeps the chips in the row. The bar hides while the mobile menu is open. The same inset is `scroll-padding-bottom`, so keyboard focus and scroll-into-view land above the bar. Focus inside the bar clears that inset, so a chip does not scroll the page. Browse `h1` is visually hidden except `/de/agenda/`, which shows Agenda. Agenda’s native date field is unchanged; its submit is the NavArrow (accessible name Anzeigen), the same primary square as Kreis Weiter. Its popup is an ink/paper month grid (same overlay chrome as quartier: 2px ink frame, square corners, no shadow). Past days are disabled; selected day is ink fill. No-JS keeps the browser picker.

### Footer

Decided 2026-10-21 (variant A of the canvas “Chreis.Plus · Header & Footer”, row “Footer A · alle Saisons”). It replaces the single hairline bar of links and logos.

- **Ground:** full-bleed ink (`{colors.ink}`) with paper text, set off from the page by its own colour, not by a rule. Block-start margin 4rem from 64rem, 3rem below. Content sits in the shared 90rem chrome column; padding-top 4rem (3rem below 64rem).
- **Season circles:** two decorative circles in the two season colours that are not the lightest, cropped at the top-right edge, each with the circle shadow (`0 0.22rem 0.3rem`, 28%). From 64rem 17.5rem and 7.5rem; below 11.25rem and 4.5rem. `aria-hidden`. Known limit (accepted, decorative): in Winter the dark green and indigo barely show on ink.
- **Layout from 64rem:** one grid row: the wordmark (paper variant: ink letters swapped to paper, mascot unchanged, 10.5rem) · three link groups · the partner circle (20rem), column gap 2.5rem. Below 64rem: wordmark (9.375rem), Entdecken full width, Daten & Quellen and Projekt side by side, the partner circle centred (17.5rem), then the meta row pinned to the end.
- **Link groups:** Entdecken (Aktivitäten, Ressourcen, Treffpunkte), Daten & Quellen (Quellenverzeichnis, Fehlende Quelle melden, Open Data), Projekt (Rechtliches, Code auf GitHub). Each is a `<nav>` labelled by its heading. Headings 0.875rem Black uppercase, letter-spacing 0.02em, in the season’s lightest colour when it reaches 4.5:1 on ink, else paper (Winter). Links Regular 1rem paper, min block size 2.75rem; hover underlines (2px, offset 0.16em). Entdecken links lead with a 12px type-colour dot ringed 2px in paper.
- **Partner circle:** a circle in the season’s lightest colour (Frühling `{colors.fruehling-3}`, Sommer `{colors.sommer-3}`, Herbst `{colors.herbst-3}`); when that colour is under 4.5:1 against ink it is paper instead, which in Winter reads as snow. Centred stack: “Ein Projekt von” (0.8125rem Black, ink), the Urban Equipe logo (3.25rem high), “in Kooperation mit”, the Stadt Zürich Sozialdepartement logo (2.75rem high). Circle shadow as above. Both logos are links to the partners, opening a new window, named “…, neues Fenster”.
- **Meta row:** a 1px hairline (paper at 28%) above; the CC BY-SA 4.0 licence link with the CC glyph (“Inhalte und Daten unter CC BY-SA 4.0”, “CC BY-SA 4.0” below 64rem) at the start, the GitHub icon link (2.75rem square) at the end.
- **Focus:** 3px outline, offset 2px, in the lightest season colour when it reaches 3:1 on ink, else paper.
- **Copy to confirm:** the headings “Entdecken”, “Daten & Quellen”, “Projekt” and the licence sentence are new wording.
- On Karte and Agenda the sticky filter bar still rests directly above the footer.

### Detail when-rail

Aktivität detail only. A type-colour box (`.detail-when.aktivitaet__when`). From 64rem it is 15rem, hanging from the 9rem left column over the hero. Below 64rem it is a full-width bar under the image (date 0.875rem, clock 1.125rem). The calendar date leads as `Montag, 2. Dezember 2026`. The clock span follows as `16:00 – 20:00` (Black, tabular). Recurrence sits under those, or Black 1.125rem when it is the only when-signal. Date and time do not appear in the prose shell. Treffpunkt and Ressource pages have no when-rail.

### Detail share tools

Aktivität and Treffpunkt detail share the same secondary icon tools: calendar, copy link, compact Hervorheben. From 64rem they sit in the 14rem column beside the title. Treffpunkt’s calendar feed is every dated activity at that place. “Stimmt etwas nicht?” and Quellenverzeichnis sit at the end of the page, under the related activities, right-aligned. The Treffpunkt photo and the related-activity cards stay as they are.

### Marker-link (signature)

Text-marker swipe on **every** Eintrags-Karte, detail Quelle (and matching detail outbound links), and the start title. The brush is a layer behind the letters (`::before`, `z-index: -1`); the glyphs stay solid ink and are not masked. Fill is `--marker-bg` at 40% opacity. On a card that fill is one of the three active season colours, assigned once per configured neighbourhood (stable hash order, then dealt `--color-season-1`, `--color-season-2`, `--color-season-3` so the three slots differ by at most one). The card mark is the neighbourhood name as text, Regular 400, and does not link to the Kreis page. The start title uses `--color-season-3` and stays Black. Detail Quelle stays a real link. The fill is a self-hosted fibrous brush mask (`marker-brush.svg`, SVGBox pen-brushes brush-1): even-odd bristle holes so paper shows through the stroke, rough edges. No underline at rest or hover. Hover: slight brightness lift. Focus on links: 2px `--focus-color` outline (WCAG 1.4.1 — colour is not the only cue). Do not load brush artwork from a foreign host.

### Logo

Two-line **chreis / plus**, Black 900 lowercase, ink `{colors.ink}`. Mascot circle per Designkonzept `#80D6F7`. Shipped instances paint the mascot via `logo_accent` `{colors.brand-logo}` (and type fill when a type is active). Keep the mark on-host; do not redraw it in a serif or in pure black.

## Do's and Don'ts

### Do:

- **Do** keep the surface quiet and let listing content (photos, titles, marker-links) supply energy.
- **Do** map colour only to Aktivität / Ressource / Treffpunkt using the season × type table in Colors, then pair it with a stable category icon.
- **Do** mark the neighbourhood on every card with a seasonal brush (even split of the three season colours, not the type colours, and not a Kreis link) and keep a marker-link on detail Quelle, with a focus outline (never an underline), and keep APCA/WCAG pairs green for every season.
- **Do** self-host Roboto Regular + Black (`woff2`, `font-display: swap`) and every other asset (scripts, tiles, icons) on our hosts.
- **Do** design mobile first: menu control on the logo row below `64rem`, three type overview links from `64rem`, wrapping filter links, icon AnsichtNav, cards that can stand in one column.
- **Do** use ink `{colors.ink}` (not `#000000`), paper white, and muted `{colors.muted}` as season-stable neutrals.
- **Do** send Ressourcen from the header to the Liste overview; category chips stay in FilterBar.
- **Do** follow the Image Cascade Rule; Ressource always shows the type-colour fallback with season circles and illustration.
- **Do** put Aktivität start/end/recurrence in the type-colour when-box (date long-form, then clock Black), not in the description paragraph.
- **Do** keep a 2px ink frame on every action button face: primary is season-1 fill with `--color-season-1-on` content and hovers to ink fill / paper content; secondary is paper fill / ink content and hovers to the season-1 fill. Cross-fade in 180ms.

### Don't:

- **Don't** underline marker-links; the brush fill is the highlight. Focus uses outline.
- **Don't** load Google Fonts, serif faces, or any font/script/tile/cookie from a foreign host.
- **Don't** use pure black `#000000` for ink or wordmark.
- **Don't** treat the desktop mockup mega-menu (three always-open columns) as the mobile or default system.
- **Don't** invent a FILTER mega-dropdown from the desktop comps; quartier is a native `<details>` overlay in FilterBar.
- **Don't** revive two-letter oversized graphics or Ressource photos.
- **Don't** invent testimonials, partner logos, usage numbers, or extra public locales.
- **Don't** add drop shadows (beyond the Eintrags-Karte hover offset), cut-corners, pills, a third Roboto cut, or a second type family to “enrich” the quiet atlas.
- **Don't** format Aktivität when as a combined `DD.MM.YYYY HH:MM` body paragraph.
- **Don't** wash an action button toward gray on hover. The hover is the other face of the pair.
- **Don't** colour the card hover with season-1 or underline the card title on hover; the hover is the season-3 offset, the arrow fill and the lift.
- **Don't** frame a button in the season’s darkened text tone (`--color-season-1-text`) or drop the frame on a light season. The frame is ink; the season colour is only ever the fill.
