---
name: Chreis+
description: Quiet pastel atlas for sociocultural Treffpunkte, Aktivitäten, and Ressourcen — one primary blue, three type colours, black on white; content animates a tidy, mobile-first surface.
colors:
  ink: "#000000"
  paper: "#FFFFFF"
  muted: "#A7A5A6"
  primary: "#7DC8E6"
  primary-light: "#CBE9F5"
  aktivitaet: "#FFF0A0"
  ressource: "#AF91B8"
  treffpunkt: "#AFC89B"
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
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.55rem 1rem"
    height: "{spacing.touch}"
  button-primary-hover:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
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
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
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
    backgroundColor: "color-mix(in srgb, var(--color-primary) 40%, transparent)"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "0.05em 0.22em 0.08em"
  filter-chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "44px"
    height: "44px"
  filter-chip-selected:
    backgroundColor: "var(--color-type-aktivitaet)"
    textColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "44px"
    height: "44px"
  current-choice:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "{spacing.touch}"
    padding: "0.35rem 0.8rem"
  option:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.35rem 0.7rem"
  option-checked:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0.35rem 0.7rem"
  map-marker-treffpunkt:
    backgroundColor: "{colors.treffpunkt}"
    borderColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "18px"
    height: "18px"
  map-marker-aktivitaet:
    backgroundColor: "{colors.aktivitaet}"
    borderColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "18px"
    height: "18px"
  map-marker-ressource:
    backgroundColor: "{colors.ressource}"
    borderColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "18px"
    height: "18px"
  filter-sentence-value:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.ink}"
    padding: "0 0.18em 0.04em"
  filter-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink}"
    borderColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 1rem"
    height: "{spacing.touch}"
  footer:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.ink}"
---

# Design System: Chreis+

## Overview

**Creative North Star: "Quiet Pastel Atlas"**

Visual authority is the brand guideline of November 2026 (new logo and colour sheet: one primary colour and three additional colours) together with the [Designkonzept](https://app.notion.com/p/3d46f6354c4d808e81eaff6150b6bdaf) (Stand 7. September 2026) for everything the guideline does not touch. Closed Entscheide plus the shipped `theme.yml` / CSS win over desktop mockups. The reference implementation of every token and component below is the Claude Design System artifact "Chreisplus" (tokens, component previews, bundle); this file is the contract for the repository.

**Changed 2026-11-30 (header on scroll, built, after the ZVV header):** the header box runs full bleed on its own solid paper and stays in view at every scroll position; it no longer slides away on scroll down. Stuck over content it takes a soft shadow (`0 0 6px`, ink at 15%), the one blurred shadow (see Elevation). From 64rem the hairline runs edge to edge; below 64rem there is no hairline and the shadow is the edge, with 0.5rem of paper under the wordmark. Sticky bars under the header (agenda rail, day bars, Karte “zurück”) carry 8px of paper past both edges so a hovered card does not show beside them. See Portal header.

**Changed 2026-11-16 (highlight carousel, quieter, built):** the carousel no longer moves by itself and does not loop. Pause, the position bubbles and the round arrows over the slide are gone. One pair of square step buttons and a “2 / 7” counter sit in the heading row. Slides, colour fields and Mehr anzeigen are unchanged. See Highlight carousel.

**Changed 2026-11-11 (detail pages B2, built):** the Aktivität and Treffpunkt detail pages share one skeleton: a full-bleed banner, a title plate with a type strip pulled up over it, a sidebar with Merken & teilen and Organisation, and Ort & Anreise as a full-width band. Without a photo the banner shows the logo smiley, like the cards. The when-rail and the icon share tools are gone. See Detail Pages.

**Changed 2026-11-11 (card fallback, built):** an Eintrags-Karte without a photo shows the smiley from the logo, smile and plus taken apart in one of six arrangements, instead of three circles. See Cards.

**Changed 2026-11-05 (map and filters, built):** map markers take the type colour, without a symbol. On Karte the map runs full-bleed behind the header as a tilted strip that fades into paper and opens to full screen. On the start and Kreis pages the map moves to the top as the hero. Treffpunkte and Aktivitäten share one filter model: a filter sentence as the visible `h1`, a Filterleiste at the bottom and one Filter-Blatt. See Map and Filters.

**Changed 2026-11-04 (brand guideline):** the four seasonal palettes are gone, with no replacement and no rotation. There is one primary colour, `{colors.primary}`, and one colour per entity type. Ink is pure black. There are no darker "text on paper" variants of any colour. Entry Cards carry no category icons and no category chips, platform-wide. The new two-line logo replaces the raster wordmark and the accent mask.

The surface stays quiet and tidy: black on paper, hairline rules, no drop shadows at rest, no decorative chrome. The one lift is the Eintrags-Karte hover (see Cards / Containers). Life comes from the listings — photos, titles, places, times, and the marker-link to each source. The three light type colours belong to the public entity types (Aktivität, Ressource, Treffpunkt). Primary blue does every job the seasons used to do: actions, current choices, highlights. Map markers take their type colour. The public name is Chreis+; the wordmark is two-line **chreis / plus**.

Hierarchy is mobile-first. Desktop mockups (mega-menu, three-column tile grid, FILTER dropdowns) are historical comps, not the layout contract. The shipped header is three type overview links; cards stack to one column on a narrow viewport; Liste / Karte / Agenda switch through an icon segmented control; on Treffpunkte and Aktivitäten the switch moves into the Filter-Blatt (see Filters). Roboto Regular and Black are self-hosted. Nothing is loaded from a foreign host.

**Key Characteristics:**
- Quiet paper surface; content supplies the energy
- Type colour = entity type, also on map markers; primary blue = everything else (action, current choice, highlight)
- All four brand colours are light: content on them is always ink, never paper
- Neutrals: ink `#000000`, paper, muted
- Two-cut Roboto only (Regular 400 + Black 900); headings are versal (Black uppercase); HL2 category items stay lowercase
- Marker-link on every card and detail; hover/focus always has a non-colour cue
- Rectangular controls and 2.75rem touch targets; circles are FilterBar category chips, map markers and decorative circles
- WCAG 2.2 AA + APCA gated for the one palette

## Colors

One palette, all year. Build emits `--color-primary`, `--color-primary-light`, and `--color-type-aktivitaet`, `--color-type-ressource`, `--color-type-treffpunkt`, plus `-on` for content on each fill (always ink). There is no `active_season`, no `--color-season-*`, and no `-text` token: a colour that would have to read on paper is not darkened, the element is ink instead. `--focus-color` is ink.

| Role | Token | Hex | RGB | Ink on it |
| --- | --- | --- | --- | --- |
| Primary | `{colors.primary}` | #7DC8E6 | 125, 200, 230 | 11.3:1 |
| Primary light (40% on paper) | `{colors.primary-light}` | #CBE9F5 | — | 16.5:1 |
| Aktivität (yellow) | `{colors.aktivitaet}` | #FFF0A0 | 255, 240, 160 | 18.2:1 |
| Ressource (lilac) | `{colors.ressource}` | #AF91B8 | 175, 145, 184 | 7.6:1 |
| Treffpunkt (green) | `{colors.treffpunkt}` | #AFC89B | 175, 200, 155 | 11.6:1 |

On paper the fills reach only 1.15:1 (yellow), 1.8–1.9:1 (green, blue) and 2.8:1 (lilac). They are never text and never an icon on paper. Where a fill sits on paper, a 2px ink edge or ink content carries it (buttons, cards, markers, the detail type strip).

### Primary

The logo circle and the one action and emphasis colour. It takes every job the three season colours had:

- **Action:** primary button fill, secondary button hover fill, the open menu control.
- **Current choice:** current Ansicht segment, time filter, agenda dial, selected day, checked options, pressed "Nur in" option, the detail meta panel.
- **Highlight:** Eintrags-Karte hover (offset shadow and arrow square), hero and start-title markers, marker-links (40%), Ansicht and date frames, the search-glass rule on hover, text selection (primary background, ink text).
- **Map markers:** no longer primary. Since 2026-11-04 they take the type colour (see Map markers). Primary stays on the map chrome: the control frame and the pressed 2D toggle.
- **Footer:** the footer ground is `{colors.primary-light}`, primary at 40% on paper, emitted as a solid colour.

### Type colours

Entity identity: header rules, card ground when there is no photo, FilterBar selected chip fill, the detail banner and type strip, agenda day rules, footer dots, map markers and the map legend dots (with a 2px ink ring). Not as text, not as an icon colour on paper. Arrows and labels in the header are ink.

| Type | Fill |
| --- | --- |
| Aktivität | `{colors.aktivitaet}` |
| Ressource | `{colors.ressource}` |
| Treffpunkt | `{colors.treffpunkt}` |

The four brand colours sit close in lightness (primary and Treffpunkt green are about 1.0:1). Never tell types apart by colour alone: every type colour comes with its label. On the map the label is the legend, the popup and the card list (markers carry no symbol).

### Decorative sets

Carousel slides, hero bubbles, the start-page circle collage and the detail-hero fallback circles cycle through the four brand colours (primary plus the type colours). On an Eintrags-Karte fallback the logo smiley takes two of primary and the two other type colours (see Cards).

### Neutral

- **Ink** (`{colors.ink}`): pure black `#000000`. Body text, borders, the 2px frame on every action button, focus ring, header labels and arrows, content on every brand fill.
- **Paper** (`{colors.paper}`): page background, primary button hover fill, the footer partner circle.
- **Muted** (`{colors.muted}`): hairline mixes, map canvas wash, placeholder badge fills. Not a type colour; never running text.

### Named Rules

**The Type-Colour Channel Rule.** Type colour carries entity type (Aktivität, Ressource, Treffpunkt). Categories are never hue-coded.

**The One-Primary Rule.** Every action, current choice and highlight is primary blue. Never use a type colour for an action, and never use primary to mean a type.

**The Ink-On-Fill Rule.** Content on any brand fill is ink. Never paper on primary or a type colour, and never a darkened variant of a brand colour on paper.

## Typography

**Display Font:** Roboto Black 900 (self-hosted `woff2`, `font-display: swap`; fallback `system-ui, sans-serif`)
**Body Font:** Roboto Regular 400 (same family, same host)
**Label/Mono Font:** none — labels are Roboto Black at smaller size

**Character:** One grotesque, two cuts. Weight plus casing carry hierarchy so the surface stays quiet; there is no serif contrast and no size-spectacle display face.

`@font-face` ships only weights 400 and 900. Do not introduce Regular Italic, Medium, or Bold files. CSS `font-weight: 700` on detail `<dt>` is a local defect, not a third cut.

### Hierarchy

- **Display / HL1** (Black 900, about 1.125rem in the header, versal, line-height 0.95): type-group titles (Aktivitäten, Ressourcen, Treffpunkte). Versal is this uppercase: `text-transform: uppercase` on Roboto Black, not small caps and not a new cut. Headings (`h1`–`h6`) use that same versal. Browse page headings are visually hidden (the agenda hub keeps a visible Agenda `h1`), except on Treffpunkte and Aktivitäten Karte and Agenda, where the filter sentence is the visible `h1` (see Filters). Card titles use the same cut and casing without a separate size token (browser heading size + `line-height: 0.95`).
- **Hero** (Black 900, versal, line-height 0.95): the start-page banner and the Kreis banner (`h1` in `.start-hero`). Size `clamp(1.75rem, 4vw, 2.75rem)`; from 64rem `clamp(3rem, 4.2vw, 3.5rem)`. Always one line (`white-space: nowrap`, decided 2026-11-04 with the map hero): the cap of 3.5rem keeps “Züri, was machsch?” inside the 700px text column; the former 4.5rem cap wrapped it.
- **Headline / HL2** (Black 900, lowercase): nav category items (essen, machen, lernen, spielen, treffen). Distinguish from versal headings by casing, not by inventing a serif or a third weight.
- **Title** (Black 900, uppercase, line-height 0.95): Eintrags-Karte titles linking to detail.
- **Body** (Regular 400, sentence case, 1rem / 1.4): descriptions, addresses, times, form copy. Nested detail prose max inline size 48rem; page chrome stays 90rem.
- **Filter sentence** (Black 900, versal, 2.25rem / 1.05 from 64rem, 1.875rem Karte and 1.5rem Agenda below, `text-wrap: balance`): the visible `h1` on Karte and Agenda; filter values on a primary-light slab.
- **Label** (Black 900, 0.875rem): search field label, Suche typeline, header “Zur Suchseite”, compact meta. Map attribution is Regular 0.75rem, not a new family.

Wordmark: the two-line **chreis / plus** SVG of November 2026 (see Logo). It is artwork, not live text: never rebuild it from Roboto. The CSS fallback, when the file is missing, is a single-line `chreisplus` at 1.5rem Black lowercase.

### Named Rules

**The Two-Cut Roboto Rule.** Only self-hosted Roboto Regular and Black. No Google Fonts, no serif, no extra weights.

**The Case Hierarchy Rule.** Headings (`h1`–`h6`), including the start and Kreis hero, are versal: Black uppercase via `text-transform`, the same face as HL1. HL2 nav category items stay Black lowercase. Body is Regular sentence case; tile subpoints stay lowercase Regular. Do not fake hierarchy with a second family or with small caps.

**The Pipe Separator Rule.** Decided 2026-11-29. Items on one line are separated by a pipe with a space on each side: `So 29.11.2026 | 17:00 | Quartierverein Affoltern`. Never use the middle dot (`·`) or a bullet (`•`) as a separator, in the UI, in mails or in mockups. A pipe is decorative punctuation: when it sits between elements rather than in one text run, mark it `aria-hidden="true"`. The en dash stays for ranges (`18:00–19:45`).

## Layout

Mobile-first. Logo and search sit above three stacked type overview links. Below 40rem, listing cards are one column; from 40rem to 64rem, two columns; from 64rem, three columns. From 64rem the header becomes a five-column grid: wordmark, three type columns (subgrid when supported), search. That desktop row is three overview links, not an accordion and not a mega-menu.

Page chrome shares one column: `.page-shell--wide` and `.page-shell--diagnose` both use `--content-max-inline` (90rem) with `max-inline-size: min(var(--content-max-inline), 100% - 2rem)` and shell padding `clamp(1rem, 3vw, 1.5rem)`. Browse hubs, Diagnose, Danke/Fehler, 404, Abo, and Quelle-melden sit in that column so header, body, and footer align at every viewport. Nested `.page-shell--detail-prose` (`--detail-prose-max-inline`: 48rem) is the reading measure on entity detail pages and on Rechtliches, Open Data, and Quellenverzeichnis (wide outer shell, 48rem inner column). It is not a page-level main shell. That nested column is `inline-size: 100%` capped at 48rem. Sparse blocks such as the detail locator map fill the same measure as the hero prose and do not shrink-wrap to the canvas. Aktivität and Treffpunkt detail use their own 73rem shell over a full-bleed banner (see Detail Pages); the Ressource forwarding page uses the 48rem nested shell.

Rhythm is a 0.25rem-based stack: 0.25 / 0.35 / 0.5 / 0.75 / 1 / 1.5 / 2rem, with header block-end `clamp(1.5rem, 4vw, 3rem)` (below 64rem every page title, the start and Kreis hero included, starts at least 1.5rem under the logo) and card grid gap `clamp(1.25rem, 2.4vw, 2rem)`. Interactive hits are at least 2.75rem (44px). Filter state is URL-native. The current header type group keeps its 10px type rule; label and arrow stay ink. On Treffpunkte and Aktivitäten every filter and the view switch sit in one Filter-Blatt, opened from the Filterleiste at the bottom or from the filter sentence (see Filters). Ressourcen filter by Ort only, through the filter sentence and the Filter-Blatt (see Ressourcen). FilterBar stays on the Treffpunkt and Aktivität Liste. All views share the same URL filter dialect.

Public UI language is German (`de`). Do not add locales in chrome.

Below 52rem, the Kreis landing stylesheet sets the highlight carousel’s block-start margin to 0.75rem and its block-start padding to 0 so the carousel sits closer to the hero. Do not promote that tightening into start-page spacing.

### Named Rules

**The Mobile-First Rule.** Design the narrow viewport first. Do not treat desktop mockup mega-menu, three-column-only tiles, or FILTER dropdowns as the system.

**The Shared Chrome Column Rule.** Page mains use the 90rem / `100% - 2rem` shell. Do not give Diagnose, Danke, or other full-page mains a narrower cap. Keep 48rem for nested prose on entity detail and on Rechtliches / Open Data / Quellenverzeichnis, and let that nested shell fill its max (`inline-size: 100%`) so maps and other sparse blocks match the reading measure. Aktivität and Treffpunkt detail use the 73rem detail shell instead (see Detail Pages); keep their description at most 44rem.

**The Touch-44 Rule.** Controls, nav rows, chips, and Ansicht segments are at least 2.75rem in the hit axis.

**The When-Leads Rule.** On Aktivität detail, the clock span is the primary when-signal: Roboto Black 1.125rem, left of the description, never inside the copy shell. Calendar date is Regular 0.875rem under the clock. Recurrence stays in that rail; when there is no start/end clock it takes the Black treatment.

## Elevation & Depth

Flat paper at rest. No blurred or rest-state `box-shadow`. The stuck header is the one blurred shadow: `0 0 6px` in ink at 15%, only while it sits over content, never at rest (decided 2026-11-30). The two rest-state exceptions: the Eintrags-Karte and Ressource card hover face (a hard 8px offset in `--color-primary`, no blur) and the decorative circles on the start page and in the footer (`0 0.22rem 0.3rem`, ink at 28%). Depth is a 1px hairline mixed from ink (about 18–36% into transparent) or a 4px solid type-colour rule under the header type titles. Type fill appears as the full-bleed media ground when there is no photo. On an Eintrags-Karte and on the Aktivität and Treffpunkt detail banner it carries the logo smiley, flat. Marker-links are highlighter slabs, not lifted pills. The map has no frame: it runs full-bleed behind the header and fades into paper at the top (on the start and Kreis heroes also at the bottom and towards the text). Never a floating card.

### Named Rules

**The Flat Paper Rule.** Surfaces stay flat at rest. Do not add offset drop shadows, except the Eintrags-Karte hover face. The stuck header's soft edge is not a rest state. Hairlines, type rules and the 2px ink card frame are the structural edges.

## Shapes

Cards and media are square-cornered. Controls, inputs, buttons, overlays, map chrome, and option chips are rectangles (`border-radius: 0`). Circles are the FilterBar category chips (44×44), map markers, and decorative circles. Do not mix cut-corners, split-radius search, or a global 8px Material radius onto cards.

### Named Rules

**The Sharp Geometry Rule.** Every chrome element is a rectangle or a full circle. Circles are FilterBar category chips, map markers and decorative circles. No hybrid forms (cut-corner or mixed radii).

## Components

Ink-framed controls: primary blue fills action buttons inside a 2px ink frame. Type colour appears on identity (nav rule, card ground, selected filter chip, detail type strip), never as a button style.

### Buttons

Action controls use primary as fill, framed in ink. Ink is pure black `#000000` and stays the text, frame and hairline colour. The button border is a 2px ink frame on every face, so the swap does not move the box; primary is only 1.9:1 on paper, so the frame, not the fill, carries the edge. Content is always ink: on primary 11.3:1, on paper 21:1. Primary and secondary trade faces on hover. Fill and content cross-fade together: `background-color`, `color`, and `border-color`, 180ms `ease` — the same timing as the highlight carousel controls. `prefers-reduced-motion: reduce` sets `transition: none`. Disabled stays on the rest face (`opacity: 1`, no hover swap).

- **Shape:** square (`border-radius: 0`), min-height 2.75rem, padding about 0.55rem 1rem, Black 900. The highlight step pair is two 2.75rem squares inside one 2px ink frame (see Highlight carousel).
- **Primary (rest):** primary fill, ink content. Weiter, Suchen, Aktivitäten anzeigen, Treffpunkte anzeigen, Weitere Infos, Meldung submit, Mail-Abo submit, Hervorheben submit.
- **Primary (hover):** paper fill, ink content, ink border. Not ink fill.
- **Secondary (rest):** paper fill, ink content, ink border. Mehr anzeigen, the highlight step pair, the mobile menu control (its open face and motion: Navigation), Route, and the activity icon tools (calendar, copy link, compact Hervorheben).
- **Secondary (hover):** primary fill, ink content, ink border. The open menu control keeps that filled face.
- **Tertiary (Kreis landing only):** “Kreis wechseln”, the `<details class="kreis-switch">` summary. No border, transparent background, ink text `{colors.ink}`, Roboto Regular 400 at 0.875rem (`{typography.tertiary}`) with `font-style: italic`. Not Black 900, and not an italic font file. No underline at rest. Hover underlines only (`text-underline-offset: 0.18em`) and does not invert to an ink fill. Focus stays the 3px ink outline, offset 2px. Min block size 2.75rem keeps the touch target; there is no visible box. The start-page chooser stays primary: “Was läuft im”, the native select, and the NavArrow submit (accessible name Weiter) remain primary buttons. Do not restyle that control as tertiary. Open, the same select and Weiter sit on the paper panel under the label.
- **Focus:** `:focus-visible` is a 3px ink outline (`--focus-color`), offset 2px. On the highlight slide, the step pair and Mehr anzeigen use the ink/paper double ring so the ring stays visible on any fill.
- **Not this pair:** text links (ink, underline 0.12em / offset 0.16em), including Quellenverzeichnis, FilterBar chips, Ansicht segments, filter chips, and agenda dots.

**The Ink Frame Rule.** Every action button keeps its 2px ink frame on every face. Primary stays under 3:1 against paper, so the frame, not the fill, carries the edge. Content is always ink.

### Highlight carousel

Start page (“Empfohlen für Zürich”) and Kreis landing (“Empfohlen im Kreis n”), `HighlightBanner.astro`. Decided 2026-11-16, option A of the mockup “Hervorhebung, leiser”.

- **Slides:** unchanged. One slide fills the width: photo beside the copy from 40rem (half and half, 32:9, min 11rem), photo above the copy below 40rem. The copy sits on a brand fill that cycles primary, Aktivität, Ressource, Treffpunkt (see Decorative sets); chips, title (2rem from 40rem), up to four lines of text and the secondary Mehr anzeigen button. The slide stays in the page column at every width.
- **No motion of its own:** no autoplay, so there is no pause control (WCAG 2.2.2 does not apply). The track moves only on swipe, wheel, the step pair or the arrow keys.
- **No loop:** the first and last slide are ends. At an end the step button keeps focus and stays in the tab order with `aria-disabled="true"`; its glyph turns `{colors.muted}` and it has no hover face.
- **Heading row:** the `h2` on the left; on the right a counter (“**2** / 7”, 0.875rem, current number Black, tabular figures, `aria-hidden`) and the step pair. Without a heading the row carries only the controls, end-aligned. Below 40rem the heading may wrap; the controls stay on its row.
- **Step pair:** two 2.75rem squares in one 2px ink frame with a 2px ink divider, paper face, ink arrow (the Eintrags-Karte arrow, stroke 3, square caps). Hover: primary fill. Accessible names “Vorherige Hervorhebung: {Titel}” and “Nächste Hervorhebung: {Titel}”, plain at an end. Nothing lies over the slide.
- **Semantics:** the section has `aria-roledescription="Karussell"`; the slides are an `ol` labelled “Hervorhebungen”, so position is read from the list. Every slide stays in the accessibility tree, so the list announces “2 von 7”; only the link of the slide in view is in the tab order (the others take `tabindex="-1"`). ArrowLeft and ArrowRight anywhere in the section step one slide. When the slide in view changes by any means (key, step button, swipe, wheel) while focus is on a slide's link, focus follows to the incoming slide's link.
- **Without JS:** the track is a native scroll-snap strip; the controls stay `hidden`.
- **Reduced motion:** steps jump instead of scrolling smoothly; no transitions.

### Chips

- **No chips on cards.** Since 2026-11-04 Eintrags-Karten carry no category icons and no category chips, on photo and fallback alike, platform-wide.
- **FilterBar category chip:** 44×44 circle with the instance icon masked in ink (36px) and the HL2 name under it. Inactive: paper fill, 2px ink ring, ink icon. Selected: the type fill (`--color-type-*`), ink icon, ink ring. Not hue-coded by category.
- **Option chip:** paper fill, 1px ink border, square corners; checked = primary fill / ink text (Abo frequency, Meldung options).
- **Eigenschaften placeholder:** muted-on-paper rectangle, 0.8125rem Black, 1px ink-mix border — style only, no live `eigenschaften` data.

### Cards / Containers

The Eintrags-Karte (`EntryCard.astro`). Decided 2026-10-21 as variant C of the canvas “Chreis.plus Entry Card”.

- **Corner Style:** square; media `aspect-ratio: 3 / 2`, `object-fit: cover`, `overflow: hidden`.
- **Frame:** 2px ink border on all four faces, paper fill. A 2px ink rule separates media and body. Cards in one grid row stretch to the same height (`align-items: stretch`); the footer row sits at the bottom.
- **Body:** padding 1rem, stack gap 0.5rem. Black uppercase title (detail link, `line-height: 0.95`, `text-wrap: balance`), optional Regular description, then a footer row: the marker-link (see Marker-link) on the left, the arrow square on the right. Category text and times are not in the body.
- **Arrow square:** 2.75rem, 2px ink frame, paper fill, ink right-arrow (3px stroke, square caps). Decorative (`aria-hidden`); the title link stays the hit target.
- **Time box:** no category chips and no icons on the media (see Chips). On Agenda and on Treffpunkt related Aktivitäten, occurrence start/end clock times sit in a small square box on the media (top-right): paper fill, ink text, no border and no outline, so the time is not mistaken for a button. Liste, Karte, Ressourcen, and Treffpunkt cards have no time box.
- **Fallback (no photo):** decided 2026-11-11 (sketch sheet of six variants), replacing the three circles. Type fill as the ground and the smiley from the logo taken apart: the smile (lower half circle) and the plus, large, often cropped by the media edge. Flat, no shadow. No icon and no ink-masked illustration. Built in `lib/liste/card-smiley.ts` and `CardSmiley.astro`; the map pin card uses the same markup.
  - **Geometry:** the logo's own units: smile radius 15.5, plus arms 2 × 5.585, stroke 3, round caps, no fill. Each piece scales as a whole, so the stroke keeps the logo's proportion. One SVG per card, `viewBox` 300 × 200 (the 3:2 media), `preserveAspectRatio` slice, `aria-hidden`.
  - **Colour per type:** take `--color-primary` and the two type colours other than the card's own, and sort them by WCAG contrast against the card's type fill. The smile takes the highest-contrast colour, the plus the next; the third stays out. Computed in `themeToCssVars` as `--color-type-*-smile` and `--color-type-*-plus` (the large and middle circle slots); no lookup table, so a theme change follows.
  - **Placement per entity:** one of six arrangements from a stable hash of the entity id (`cardSmileyLayout`, same hash as `pickIllustrationPath`). Smile `[x, y, scale, rotation]`, plus `[x, y, scale]` on the 300 × 200 box: 1 `132,123,5.83,−40°` / `118,52,5.87`; 2 `144,59,7.28,0°` / `184,−19,7.28` (only the lower plus arm shows); 3 `167,139,7.28,41°` / `224,100,7.28`; 4 `231,136,8.16,51°` / `249,176,5.87`; 5 `199,101,7.28,0°` / `265,61,7.28`; 6 `134,92,5.78,−29°` / `80,57,5.24` (the whole smiley).
  - **Known limits (accepted, decorative):** the brand colours are close in lightness. The smile reaches 1.6–2.4:1 against its ground, the plus about 1.5:1; both read by hue and size.
- **Hover (fine pointer):** the card moves `translate(-4px, -4px)` and gets `box-shadow: 8px 8px 0 0 var(--color-primary)` (hard, no blur). The arrow square fills with `--color-primary` and the arrow stays ink. A photo scales to 1.04. On a fallback the smile tilts `rotate(-14deg)` around its circle centre and the plus turns `rotate(90deg) scale(1.12)` around its own centre. The title is not underlined.
- **Timing:** translate, shadow and arrow 180ms `ease`; photo zoom 320ms `ease`; smile and plus 420ms `cubic-bezier(0.3, 0.7, 0.2, 1)`. Reduced motion: the smiley stays still.
- **Focus:** `:focus-visible` on the title link draws a 3px ink outline (`--focus-color`), offset 2px, around the whole card (`:has(a:focus-visible)`). No movement.
- **Reduced motion:** `prefers-reduced-motion: reduce` drops every transition, translate and scale. Hover still swaps the shadow and the arrow fill.
- **Hit target:** the title link stretches across the article to open detail; the marker-link stays a separate layer above that overlay. Do not wrap the article in `<a>`.

**The Card Hover Colour Rule.** The card hover is primary: offset shadow and arrow fill. Primary is about 1.9:1 on paper; the ink frame and the filled arrow carry the hover edge.

**The Image Cascade Rule.** Treffpunkt: operator photo, else the type-colour fallback. Aktivität: source → Treffpunkt photo → the type-colour fallback. Ressource: no image and no media at all; the Ressource card has a 10px type strip instead (see Ressourcen). Eintrags-Karten and the Aktivität and Treffpunkt detail banner show the logo smiley, with no ink-masked illustration. Two-letter oversized graphics are dropped.

### Inputs / Fields

- **Style:** paper fill, ink border (2px on search, 1px on Abo/Meldung), square corners, min-height 2.75rem.
- **Focus:** 3px ink outline, offset 2px.
- **Error / Disabled:** no separate visual error token in 2.9 chrome; keep ink/paper and the outline.

### Navigation

- **Portal header:** three overview links — Aktivitäten, Ressourcen, Treffpunkte. Labels are HL1 (Black, CSS uppercase), ink, with an ink right-arrow. Each whole row is the type overview (`site-header__group`): Aktivitäten open Agenda, Ressourcen open Liste, Treffpunkte open Karte. The current type (`site-header__group--current`) keeps paper behind it and its 10px rule; label and arrow stay ink. The header box runs full bleed on solid paper (its own background, so Safari 26 tints the status bar with it) and stays in view at every scroll position. From 64rem a 1px ink-mix hairline runs edge to edge at the logo/title baseline; stuck over content, the header adds a soft `0 0 6px` shadow (ink 15%). Below 64rem there is no hairline: the shadow is the edge, and 0.5rem of paper sits under the wordmark (`--kopf-luft`, given back from the header margin); the 4px type-colour rule hangs from that hairline (top edge flush with it) on every group. Type colour is the title rule only; labels and arrows are ink in every state. There is no category drawer. Hover (fine pointer) and `:focus-visible` play a one-shot 1s ease recoil on the arrow (`translateX` −0.5rem then −0.25rem, then rest — the Stadt Zürich CTA bounce); `prefers-reduced-motion: reduce` skips it. **Rule states** (decided 2026-10-21, variant B of the canvas row “Hover und Aktiv-Zustand der Bereiche”): at rest the type rule is 4px. On hover (fine pointer) and `:focus-visible` it thickens to 10px, growing upward toward the label while its bottom edge stays put, drawn as a 10px rule at `scaleY(0.4)` that scales to 1 from `transform-origin: bottom` in 180ms `ease`. The label stays ink; the arrow recoil plays as before. The current group keeps the 10px rule permanently; label and arrow stay ink. Focus adds the 3px ink outline. Known limit: the Aktivität yellow rule is about 1.15:1 on paper and barely shows at 4px; the current state is still carried by the 10px rule and `aria-current`. `prefers-reduced-motion: reduce`: no transition and no recoil, the thickness still swaps. The mobile menu groups use the same three states; on touch the current group is the one that matters. Rejected on the same canvas: a type-colour fill rising behind the label, the marker brush behind the label, and dimming the non-current groups. Below `64rem` the groups collapse into a menu on the logo row: a 2.75rem ink-framed control with three ink bars. The wordmark shrinks to `8.5rem` so the control shares that row. Search sits at the top of the open menu; a language switcher, when one exists, is the next child of `.site-menu__tools`. Desktop is the three-column type row plus the search control in column 5 (see Desktop search). On Kreis landing pages only, “Kreis wechseln” is slotted into the header as `slot="kreis"` inside `.site-header__kreis`. It is not on the start page. From 64rem it sits under the logo (grid column 1, row 2). Below 64rem it sits under the hamburger (grid column 2, row 2, end-aligned). Opening it shows the existing Kreis select and Weiter, absolutely positioned under the label on a paper background. Closed, the select is hidden.
- **Mobile menu motion:** decided 2026-10-21 (canvas “Chreis.Plus · Header & Footer”, artboard “Final · Kreuz A + Kreis C”). The menu control turns from three bars into a cross in two beats: the outer bars slide onto the middle bar (160ms), the middle bar drops out, then the two remaining bars rotate to ±45° (160ms), both `cubic-bezier(0.4, 0, 0.2, 1)`. Closing runs the same beats backwards: rotate back first, then spread. The face cross-fades to the secondary hover face (primary fill, ink bars) in 180ms and keeps it while open. The panel opens as a circle growing from the control’s centre (`clip-path: circle()`, 520ms `cubic-bezier(0.5, 0, 0.2, 1)`) and closes by shrinking back into it (300ms `cubic-bezier(0.4, 0, 1, 1)`); `visibility` flips only after the close. Inside, the three type groups rise 24px and fade in, staggered at 140 / 190 / 240ms (360ms `cubic-bezier(0.16, 1, 0.3, 1)`), and each 4px type rule draws in from the left (`scaleX`, 320ms, starting 100ms after its group). `prefers-reduced-motion: reduce`: no morph, circle or stagger; the bars swap to the cross and the panel shows at once.
- **Mobile menu order:** unchanged: search, then Kreis, then the three type groups pushed to the bottom of the panel (thumb zone). **Search filters in the menu** (decided 2026-10-21, variant B of the canvas row “Mobile · Suchfilter im Menü”): the same “Nur in” options as on desktop — Allem, Aktivitäten, Ressourcen, Treffpunkte — sit in one row directly under the search field. The row is hidden when the menu opens and appears only when the search field receives focus (tap or keyboard). It hides again when focus leaves the field and the options together while the field is empty; with text in the field it stays. Tapping an option does not count as leaving (the option keeps focus in the field via `pointerdown` `preventDefault`), and Tab from the field into the options keeps the row open. The chosen option is kept for the next reveal. Closing the menu always hides the row. Reveal: the row opens from 0 to its height (`grid-template-rows: 0fr → 1fr`, 240ms `cubic-bezier(0.16, 1, 0.3, 1)`), the options fade in and drop 8px into place, staggered 40ms each. The row scrolls sideways (`overflow-x: auto`, no visible scrollbar) and bleeds to the right edge of the screen so a cut-off option signals more. Options: 2.75rem high, 2px ink frame, 0.875rem Black uppercase, no wrap, a 4px inset bottom rule in the type colour (ink for Allem); the pressed one (`aria-pressed="true"`) takes primary fill with ink text. The group is a `<fieldset>` with a visually hidden legend “Nur in”. Reduced motion: the row shows at once. Considered and set aside on 2026-10-21: groups directly under the logo, and a permanent type bar at the bottom of the viewport.
- **Desktop search:** decided 2026-10-21 (variant B2 on the same canvas). Column 5 of the header row holds an icon-only control, 2.75rem wide: the search glass (24px, 2.4px stroke) in ink, no frame and no fill. It sits on the hairline like the type groups: glyph bottom-aligned with 6px padding below, and a 4px ink rule under it hangs from the hairline with the same geometry as the type rules. It is the one unframed icon control, an exception to the Ink Frame Rule, because it belongs to the nav row, not to the button set. Accessible name “Suche”, `aria-expanded`, `aria-controls` pointing at the panel. Hover (fine pointer) and open: the 4px rule turns primary, the glyph stays ink; open, the glass becomes a cross. Colour cross-fade 180ms. The panel is a full-width paper band directly under the hairline, laid over the page (it does not push content down), with a 2px ink bottom rule. It opens top-down (`clip-path: inset()`, 320ms `cubic-bezier(0.16, 1, 0.3, 1)`). Inside, at `page-shell--wide`: the label “Suche in Chreisplus” (0.875rem Black), a 4.5rem field (2px ink frame, 2rem Black) joined to a primary “Suchen” button of the same height, then a “Nur in” row of option buttons: Allem, Aktivitäten, Ressourcen, Treffpunkte. Each is 2.75rem high with a 2px ink frame, Black uppercase, and a 4px inset bottom rule in its type colour (ink for Allem). The pressed one (`aria-pressed="true"`) takes primary fill with ink text. The control and Escape close the panel, and focus returns to the control. Reduced motion: no clip animation. The language switcher, when it exists, sits left of the search control in the same column.
- **Menu control element:** decided 2026-10-21: the mobile menu control is a real `<button type="button" aria-expanded aria-controls="site-menu-panel">`, accessible name “Menü”, toggled by `site-header-client.ts`, which also drives the motion above. It replaces the hidden checkbox plus label, which screen readers announce as a checkbox instead of “button, expanded”. Escape closes the menu and returns focus to the control. The shipped code still uses the checkbox until this is built.
- **Category links:** live in FilterBar, not the header. HL2 lowercase from instance `kategorien.yml` (essen, machen, lernen, spielen, treffen when present). Hover/focus: muted wash + focus outline. Same mounts as the type overviews (Agenda for Aktivitäten, Karte for Treffpunkte). Ressourcen have no category links: their page is sectioned by Ressourcenart.
- **AnsichtNav:** icon segmented control (Liste, Karte, Agenda) with a 2px ink frame, square outer corners, 2.75rem segments. Current page is primary fill / ink icon; others are paper with a 10% ink hover wash. Visible names are visually hidden; `title` + accessible name remain. This is the shipped view switch; the 2026-11-04 design moved it into the Filter-Blatt (“Ansicht”) and out of the header; on 2026-11-29 that section was removed in favour of “Auf Karte anzeigen” in the Filterleiste. Shipped: on Aktivität Agenda and Karte, below `64rem` that control sits in the header between the wordmark and the menu; each segment is the same 2.75rem square as the menu control. From `64rem` it stays in FilterBar. The switch is hidden while the mobile menu is open.
- **Agenda day rail:** seven weekday links above remaining day sections, sticky at `top: 0`, paper background, 1px ink-mix hairline. Prev/next week controls flank the seven slots (prev disabled on the current day; path `von/YYYY-MM-DD` for later weeks, never before today). Desktop (`64rem+`): `Montag, 12.5.` Below: `MO` stacked over `12.5.` FilterBar on Agenda has a native date input (`min` = today); choosing a date loads the seven days starting there. In the 2026-11-04 design the date choice moves to “Nach Datum filtern” in the Filter-Blatt and the rail sits directly under the filter sentence; it still jumps within the week and does not filter. Primary/ink interpolating dial (one slot, clipped labels, ink on primary). Drag the dial to scrub the week (instant scroll, no text selection); uncovered days stay real hash links with smooth scroll except when `prefers-reduced-motion: reduce`. `user-select: none` on the rail and on the page while the dial is held. Not type-colour. No pill, no shadow.
- **Filter chrome (shipped, superseded on Treffpunkte and Aktivitäten by Filters below):** wrapping FilterBar (`AnsichtNav`, category icon chips, time links, quartier `<details>` overlay). Inactive chips are paper with an ink ring and ink icon; selected chips take the type fill with an ink icon (see Chips). The HL2 name sits under each icon. On Karte and Agenda at every width, the chips leave that row and sit in a paper bar just above the footer (1px ink-mix hairline, no shadow), under the small title “Was möchtest du tun?”. The title, the names and the icons are ink; selected chips take the type fill. The bar is sticky to the bottom of the viewport until that resting place, and it is the last control before the footer, so tab order is the filters, then the listings, then the bar. An open Kreis/Quartier list paints above the bar. Liste keeps the chips in the row. The bar hides while the mobile menu is open. The same inset is `scroll-padding-bottom`, so keyboard focus and scroll-into-view land above the bar. Focus inside the bar clears that inset, so a chip does not scroll the page. Browse `h1` is visually hidden except `/de/agenda/`, which shows Agenda. Agenda’s native date field is unchanged; its submit is the NavArrow (accessible name Anzeigen), the same primary square as Kreis Weiter. Its popup is an ink/paper month grid (same overlay chrome as quartier: 2px ink frame, square corners, no shadow). Past days are disabled; selected day is primary fill with ink text. No-JS keeps the browser picker.

### Footer

Decided 2026-10-21 (structure), recoloured 2026-11-04 (brand guideline): the ground is no longer ink but primary, lightened.

- **Ground:** full-bleed `{colors.primary-light}` (primary at 40% on paper, emitted as a solid colour, not `opacity` or `color-mix` at runtime), ink text. Set off from the page by its own colour, not by a rule. Block-start margin 4rem from 64rem, 3rem below. Content sits in the shared 90rem chrome column; padding-top 4rem (3rem below 64rem).
- **Decor circles:** two decorative circles in `{colors.aktivitaet}` and `{colors.ressource}`, cropped at the top-right edge, each with the circle shadow. From 64rem 17.5rem and 7.5rem; below 11.25rem and 4.5rem. `aria-hidden`. They read by hue and shadow (1.1:1 and 2.2:1 on the ground, accepted, decorative).
- **Layout:** three ranges, column gap 2.5rem from 64rem. From 82rem, one grid row: the standard wordmark (`logo.svg`, black letters, 10.5rem), three link groups, the partner circle (20rem). From 64rem until 82rem (proposed, to confirm against the canvas "Chreis.Plus · Header & Footer"): row 1 is the wordmark (10.5rem) and the three link groups, row 2 is the partner circle (17.5rem) aligned to the inline end, row 3 is the meta row. Below 64rem: wordmark (9.375rem), Entdecken full width, Daten & Quellen and Projekt side by side, the partner circle centred (17.5rem), then the meta row pinned to the end. From 64rem the three headings share one top line, and the group block stays centred on the wordmark and, where they share a row, the partner circle. The logo circle shows only about 1.5:1 on this ground; the black letters carry the mark.
- **Link groups:** Entdecken (Aktivitäten, Ressourcen, Treffpunkte), Daten & Quellen (Quellenverzeichnis, Fehlende Quelle melden, Open Data), Projekt (Rechtliches, Code auf GitHub). Each is a `<nav>` labelled by its heading. Headings 0.875rem Black uppercase, letter-spacing 0.02em, ink. Links Regular 1rem ink (16.5:1), min block size 2.75rem; hover underlines (2px, offset 0.16em). Entdecken links lead with a 12px type-colour dot ringed 2px in ink.
- **Partner circle:** a paper circle with the circle shadow. Centred stack: “Ein Projekt von” (0.8125rem Black, ink), the Urban Equipe logo (3.25rem high), “in Kooperation mit”, the Stadt Zürich Sozialdepartement logo (2.75rem high). Both logos are links to the partners, opening a new window, named “…, neues Fenster”.
- **Meta row:** a 1px hairline (ink at 22%) above; the CC BY-SA 4.0 licence link with the CC glyph (“Inhalte und Daten unter CC BY-SA 4.0”, “CC BY-SA 4.0” below 64rem) at the start, the GitHub icon link (2.75rem square) at the end.
- **Focus:** 3px ink outline, offset 2px (16.5:1).
- **Copy to confirm:** the headings “Entdecken”, “Daten & Quellen”, “Projekt” and the licence sentence are new wording.
- On Karte and Agenda the sticky Filterleiste rests directly above the footer.

### Detail Pages

Decided 2026-11-11 on the canvas "Chreis+ Detailseiten" (variant B2), built 2026-11-11. Mirrors the design system's README section "Detail Pages" and its Detail Page card; spec `docs/superpowers/specs/2026-11-11-detailseiten-b2-design.md`. Aktivität and Treffpunkt only; Ressourcen have no detail page (see Ressourcen).

- **Skeleton (`detail-b2.css`):** a full-bleed banner (480px wide, 260px below 64rem, 2px ink rule below), then a shell of at most 73rem (gutter 24px, 16px below 64rem) pulled up 190px (64px) over it. The HTML order is plate, aside, main content, so reading and tab order match the narrow layout; there is no CSS reordering. From 64rem a grid puts plate and main content in the first column (`minmax(0, 1fr)`) and the aside in a second (`minmax(21rem, 24rem)`) across both rows, sticky 24px under the header. Then the Ort & Anreise band 56px below and the source row. Below 64rem one column: plate, Merken & teilen, main content, Organisation, Ort & Anreise, source row. The Organisation box (or "Weitere Treffpunkte") is in the HTML twice, in the aside and after the main content, and CSS shows the one for the layout (`detail-org--seite` / `detail-org--haupt`).
- **Banner (`DetailBanner.astro`):** the photo (`object-fit: cover`) with the credit, or the fallback: the type colour with the logo smile and plus (stroke 3 in logo units, round caps, flat), coloured `--color-type-*-smile` / `-plus` like the cards. Three arrangements picked per entity with the card hash (`lib/detail/banner-smiley.ts`); the first is the design system's (wide `1000 110 −20° 14` / plus `560 120 9` on `0 0 1440 480`; narrow `250 66 −20° 6` / `88 70 4` on `0 0 390 260`). Every piece sits in the visible top area, never under the plate.
- **Photo credit:** the existing `BildNachweis` with the design system's face: a 28px `i` square (paper, 2px ink, Black) in a 2.75rem hit area at the bottom-right, above the plate overlap; open, the caption (paper, 0.75rem) sits left of the square and the square turns primary.
- **Title plate:** paper, 2px ink, padding 28px 32px 32px (18px 18px 22px). No type label and no Quartier above the title; a visually hidden "Aktivität: " / "Treffpunkt: " leads the `h1`. `h1` Black versal 3.5rem (2rem), `line-height: 0.95`, `letter-spacing: -0.02em`, balanced, `hyphens: auto` with `overflow-wrap: anywhere`.
- **Type strip:** 2px ink rule above, type-colour ground, ink content, Black 1.5rem (1.25rem), tabular figures, padding 18px 32px (14px 18px), a labelled group. Aktivität ("Datum und Zeit"): `Do 17.09.2026`, a 2 × 32px ink divider, `18:00–20:00`; a range reads `Do 17.09. – Sa 19.09.2026`; a written Wiederholung follows in Regular 1rem, a machine RRULE is not printed. Treffpunkt ("Art des Treffpunkts"): a 40px (32px) ink pictogram and the type of place, versal. The type comes from the Quelle (`lib/detail/treffpunkt-art.ts`: Spielplatz, Park, Gemeinschaftszentrum, Quartiertreff, Jugendtreff), else "Treffpunkt" with a pin.
- **Boxes:** paper, 2px ink, padding 20px, `h2` Black versal 1.125rem. **Merken & teilen:** a primary button across the width, 3.5rem, calendar icon ("In Kalender eintragen" for one .ics, "Aktivitäten abonnieren" for the Treffpunkt feed), then Hervorheben and Teilen as two secondary buttons with visible labels; no caption. **Organisation (Aktivität):** "Organisiert von", the name Black 1.25rem, a `dl` with Website; the source's own organisation counts when none is set; left out without one. "Alle Aktivitäten des Vereins" waits for a target. **Treffpunkt:** no operator, only the link row "Weitere Treffpunkte in {Quartier}" with the 2.75rem arrow square, to the Treffpunkte map filtered by that Quartier; left out without a configured Quartier.
- **Main column:** Aktivität: the description (at most 44rem, inset 8px; first paragraph 1.375rem / 1.4, the rest 1.125rem / 1.5), then the secondary "Weitere Infos auf {host}" with the external arrow. Treffpunkt: native `<details>` sections, all closed, in the order Beschreibung, Öffnungszeiten, Ausstattung, Zugänglichkeit, Kontakt, empty ones left out (`TreffpunktAbschnitte.astro`). The whole summary row toggles: padding 16px 8px, `h2` Black versal 1.5rem (1.25rem), a 2.75rem plus square that becomes a minus. Hover with a fine pointer fills the row `primary-light` and the square `primary`, 180ms. 2px ink rules between and under the sections. Facts as a `dl` with a 10rem term column (stacked below 64rem), terms Black 0.875rem versal, 22%-ink hairlines. Zugänglichkeit is drawn differently (`lib/detail/zugaenglichkeit.ts`): one row per need with a 3rem framed pictogram, the need as a Black versal label and the status in words at 1.125rem; a 1.25rem square repeats the status without relying on colour (ink with a paper tick for yes, split diagonally for partly). «Vor Ort» lists facts with the same ticked square, and a bare web address becomes a «Ausführlich auf {host}» button. Missing information is left out, never listed; with nothing left the section is skipped. A clear yes for wheelchair users or «Hindernisfrei» adds a «Rollstuhlgängig» link to the type strip that opens the section. Then "Aktivitäten an diesem Ort" and Ressourcen (Ressource cards, linked to their websites).
- **Ort & Anreise band (`DetailOrtBand.astro`):** 2px ink frame; from 64rem `minmax(0, 2fr) minmax(18rem, 1fr)`, the locator map left (at least 380px), the info right behind a 2px ink rule; below, the map 4:3 above. Info: `h2` "Ort & Anreise", the place Black 1.25rem, the address, the Quartier in Black without a marker brush (removed 2026-11-11) and "Kreis N". One secondary "Route planen" across the width to Google Maps (", Google Maps, neues Fenster"). The "Karte vergrössern" button of the design system is not built yet: the locator has no full screen.
- **Source row (`DetailQuellenZeile.astro`):** a 22%-ink hairline, "Stand … | Quelle …", then "Stimmt etwas nicht?" and Quellenverzeichnis.

### Ressourcen

Decided 2026-11-16 on the canvas "Chreis+ Ressourcen" (variant A after comments). Spec `docs/superpowers/specs/2026-11-16-ressourcen-abschnitte-design.md`. Ressourcen have **no detail page**: every Ressource link (card, map pin, highlight, Treffpunkt list, JSON-LD) goes to the Ressource's own website (`weblokalisierung`, else `source_url`, else the organisation's website), in the same window.

- **Page** (`/de/liste/ressource/`, `RessourcenSeite.astro`): the filter sentence as the visible `h1` ("Ressourcen in [ganz Zürich]", no count; the value also carries a 2px ink underline because this short sentence is mostly plain text, WCAG 1.4.1) with the Abo button beside it, a lead (Regular 1.375rem, max 40rem), then jump links (`nav` "Kategorien", one per section: title and count; 2.75rem, 2px ink, Black 0.875rem uppercase, count Regular; one sideways-scrolling row below 64rem that bleeds right). Sections carry `tabindex="-1"` (no outline) so a jump moves focus into them. No pagination: old page numbers 301 to the page.
- **Sections (Bänder):** one `section` per Ressourcenart with entries, in the order of the instance's `ressourcenarten.yml` (titles and descriptions there; core defaults: Räume mieten, Material leihen, Finanzierung finden, Wissen erlangen, Unterstützung erhalten). Full bleed, 2px ink rule on top, 72px padding (40/44px below 64rem). Grounds alternate paper and `primary-light`, counted from the end so the band above the light footer is always paper. From 64rem a `1fr 3fr` grid: `h2` (Black versal 2.25rem) and description (1.125rem) sticky on the left, cards in three columns (two from 40rem, one below). No count in the band head.
- **More than six:** a band shows six cards (two below 64rem); the rest are in the HTML and a secondary button "Alle {n} anzeigen" reveals them and focuses the first. Without JS all cards show.
- **Band map:** from three located Ressourcen a band shows the area map above its cards (16:9, 4:3 below 64rem, 2px ink frame, Ressource pins; a click enlarges the pin with the primary ring and opens the **Ressource pin card**: 280px, 2px ink, paper, padding 14px 16px 16px; Ressource-colour chip "Ressource" and close button, Black uppercase title 1.125rem, the short description at 0.875rem clamped to three lines, then the website as a framed button (host and diagonal arrow, 2.75rem). It sits beside the pin with the stem on wide screens and docks at the bottom of the map below 64rem. Every map uses this card for Ressourcen, since they have no photo).
- **Ressource card** (`RessourceKarte.astro`): 2px ink frame, paper; a 10px type strip (8px below 64rem) in `{colors.ressource}` with a 2px ink rule below, no media, no smiley; title `h3` Black versal 1.25rem stretched over the card, accessible name "{Titel}, externe Website"; description clamped to three lines (two below 64rem); foot row with the shortlink (host without `www.`) on the marker brush and the 2.75rem arrow square with a diagonal ↗. No Quartier, access, category or map hint on the card. Hover (fine pointer): the Eintrags-Karte lift (−4px, 8px primary offset) and the arrow square fills primary; focus: 3px ink outline. A Ressource without a public link renders without link, shortlink and arrow.
- **Filter:** Ort only. A Ressource without a Quartier serves the whole city and stays in every Ort. Ressourcen with coordinates get their Quartier in the import. Old category URLs still work; the sentence names the category as plain text.
- **Old URLs** `/de/ressource/{slug}/` forward (`noindex`, canonical to the website, `meta refresh 0`, a visible "Weiter zu {host}"); without a website they show title and description. They stay in the site search and leave the sitemap.

### Suche

Decided 2026-11-29, option B of the mockup «Chreis+ Suchtreffer» (grouped by type), with more room between rows and no title underlines. Built in `suche-client.ts`, `lib/suche/treffer.ts` and `suche.css`.

- **Index:** Pagefind indexes only the content of a detail page. Banner and Bildnachweis, Merken & teilen, the “Organisiert von” and “Ort & Anreise” labels, Route planen, Weitere Treffpunkte, related Aktivitäten and Ressourcen, and the Quellen line carry `data-pagefind-ignore`; so does the visually hidden “Aktivität: ” / “Treffpunkt: ” before the `h1`. The facts come as `data-pagefind-meta` (`SucheMeta.astro`, `lib/suche/treffer-meta.ts`): `title`; Aktivität `datum`, `zeit`, `tag`, `bis`, `wiederholung`, `ort` (Treffpunkt, else Organisation), `quartier`; Treffpunkt `art` (not the generic one), `quartier`, `kreis`; Ressource `ziel`, `host`. The dev index uses the same function.
- **Status:** a Black 0.875rem line “21 Treffer für „züric“”, `aria-live="polite"`. The groups themselves are not live.
- **Groups:** one `section` per type, in the order of each type's best hit. `h2` versal with the count at the right, a 10px type-colour rule below (as in the header). With every type shown, a group lists its best three current hits and ends with the secondary button “Alle {n} {Typ} anzeigen”, which presses the matching “Nur in” option and moves focus to the group heading. With one type pressed, the group lists all hits, and a secondary “In allem suchen” sits above it.
- **Row:** padding 1.25rem block, a 1px ink hairline (18%) between rows. Title `h3` Black versal 1.125rem (1.25rem from 64rem), line-height 0.95, **no underline**, at rest or on hover (as every entry title); the link stretches over the row. Facts line Regular 0.9375rem, the lead fact in Black, parts separated by an `aria-hidden` “|” in muted (The Pipe Separator Rule). Lead fact: Aktivität date (“Heute”, “Morgen” for one-day dates) then time then place, or the Wiederholung; Treffpunkt Quartier, “Kreis n”, Art; Ressource host. An ink arrow sits at the right of the title row; a Ressource row links straight to its website with the outbound arrow.
- **Excerpt:** at most two lines, and only when Pagefind marked a word the title does not already contain, so it explains the hit. Matched words are Black with no fill: type colours mean type, and primary light would read as a marker-link.
- **Series:** a written Wiederholung shows as written and never counts as past. An RRULE series counts until the day of its last occurrence (`COUNT`/`UNTIL`, expanded as on the agenda), and an endless one always; once it has started, its facts read “Regelmässig | bis {Datum} | {Zeit}” instead of the first date.
- **Past Aktivitäten:** an Aktivität whose last day is before today leaves the list and goes into a `details` “{n} vergangene anzeigen” (1px dashed ink, Black 0.875rem, +/–) at the end of its group. If no current hit is left, the group says “Keine kommenden Termine.”
- **Hover (fine pointer):** the row takes `{colors.primary-light}`, bled 0.75rem to each side, and the arrow moves 4px. **Focus:** 3px ink outline around the row (`:has(a:focus-visible)`). Reduced motion: no transitions, no arrow move.

### Map (Karte)

Decided 2026-11-04 on the canvas “Treffpunkte-Karte · Varianten” (chosen: C2 with full screen, the Filter-Blatt and the filter sentence). Built 2026-11-05.

Shipped beside the canvas, on purpose:

- `?karte=voll` fits the pins once the canvas is the viewport. The map is created inside the closed strip, and the fullscreen padding does not fit that strip.

- **Area outline:** a filtered Kreis or Quartier draws its boundary on the strip and in full screen, the same paint as the Kreis hero: fill `{colors.primary-light}` at 40%, line ink at 1.6px. The whole city has no outline.
- **Strip, closed:** the map runs full-bleed from the top of the page, behind the header, with no frame. Height 440px from 64rem (first card row at about 464px), 430px below (cards at about 446px). A paper fade lies over the top so the header and the filter sentence stay legible: solid paper to 200px, 55% at 222px, clear at 246px (below 64rem: 222 / 240 / 262px). The fade is a CSS gradient on an overlay, not a MapLibre layer.
- **Tilt:** the strip is a tilted view: pitch 62° from 64rem, 55° below. The bearing turns the area across the strip (Kreis 2: 78° wide, −12° narrow). `fitBounds` gets `padding.top` 200 (narrow 250) so no pin sits under the fade. Closed, the map takes no gestures (no drag, scroll zoom or touch pan): it shows where, and it cannot trap the page scroll on mobile.
- **Strip chrome:** “Karte vergrössern” (secondary button with the expand glyph) bottom-right. Bottom-left, at the same height, an “i” button (2.75rem, ink frame, paper) opens the attribution. The credit itself is Regular 0.75rem on paper at 85%. Both sit 16px (narrow 12px) from the edges.
- **Full screen:** “Karte vergrössern” makes the map fill the viewport (`100dvh`). Header and filter sentence stay on top, the Filterleiste stays at the bottom and now filters the pins directly. On the start page and the Kreis page the hero title, lead and legend hide. Basemap neighbourhood names are not drawn. Zoom-out stops at the fullscreen view of the city: the same padding that keeps pins clear of the header and the Filterleiste, so a pin far outside the city leaves the map. Pitch drops to 45° (narrow 38°), camera padding top about 290 and bottom about 230 (narrow 230 / 190). All gestures work. The page scroll is locked, focus moves into the map, and the state is in the URL (`?karte=voll`) so Back and shared links work. Escape and “Karte verkleinern” close it and return focus to the button.
- **Map controls:** one column with a 2px ink frame, paper, square: zoom in, zoom out, and a “2D” toggle (`aria-pressed`, accessible name “2D, Neigung ausschalten”, and “2D, Neigung einschalten” while the map is flat) that sets the pitch to 0. It is absent on the closed strip and the closed hero, which take no gestures. In full screen it sits top-right, below the header, clear of the logo and the menu. `prefers-reduced-motion: reduce` starts in 2D and swaps camera states without animation. The old season frame on the zoom control goes.
- **Cards follow the view:** the cards below list what is visible on the map. With a tilted map, take the polygon of the four unprojected canvas corners instead of `getBounds()` (its bounding box covers far too much) and leave out the faded top band.

#### Map markers

Decided 2026-11-04; replaces “every map marker is primary”.

- **Colour = type:** Treffpunkt `{colors.treffpunkt}`, Aktivität `{colors.aktivitaet}`, Ressource `{colors.ressource}`, each with a 2px ink ring. Single pins are 18px circles; clusters grow with their count and carry the count in Roboto Black ink (7.6–18.2:1 on the fills). One clustered source per type (cluster radius 40, drawn in `PIN_DRAW_ORDER`), so a cluster never mixes types. `circle-pitch-alignment: viewport` keeps markers round on the tilted map.
- **No symbol:** markers carry no type icon. The types differ by colour alone on the map, so every map with more than one type has a visible legend (type name and count), and the pin card (its type chip), the card list and the map's accessible description always name the type in text.
- **Selected and stacked:** see Map selection below.
- **Known limit:** on the light basemap the yellow fill is about 1.15:1 and the green about 1.8:1; the ink ring carries the marker.

#### Map selection (pin card and Ort-Stapel)

Decided 2026-11-05 on the canvas “Treffpunkte-Karte · Varianten”, row “Marker angeklickt”. Built 2026-11-05. It replaces the MapLibre text popup and the jump to the pinned card in the list.

- **Where it happens:** in full screen. On the closed strip and the closed hero, a tap on a pin or a stack opens full screen with that selection already open. The strip itself still takes no gestures. A cluster of different places zooms in, as before.
- **Selected marker:** 28px, 3px ink ring, and a 4px ring in `{colors.primary}` outside it (current choice is primary). The other markers stay as they are.
- **Pin card:** the same Eintrags-Karte as in the grid below: frame, photo or fallback, versal title, description and arrow square, but **without the neighbourhood marker-link** (revised 2026-11-05): the map already shows where it is, so the arrow square sits alone at the end of the footer row. On the media (revised 2026-11-05):
  - top-left: the time chip, Aktivitäten only (the date and clock, as the Agenda time box);
  - bottom-left: the type chip (“Treffpunkt”, “Aktivität”, “Ressource”). On the map the type is otherwise colour only;
  - top-right: the close button, 2.75rem, paper, 2px ink frame, ink cross, accessible name “Karte schliessen”.

  Both chips use the Chip face exactly: paper ground, no frame and no outline, ink Roboto Black 0.875rem / 1.2, padding 0.15rem 0.4rem, square, 12px from the media edges, tabular figures in the time chip. Below 64rem the description is clamped to two lines.
- **Ort-Stapel:** a cluster that does not split at the maximum zoom (all its points share one location, such as a GZ) becomes a stack. It is drawn as the cluster circle with two offset rings behind it (offset 4px and 8px up and right, same fill, 2px ink), and the count in Roboto Black. A click opens the Ort-Karte, never a zoom. Selected, the front circle takes the selected treatment above.
- **Ort-Karte:** one card for every stack, whatever its size.
  - Head: the place name (Black 1.5rem versal), the address as one line (“Bachstrasse 7, 8038 Zürich”, no neighbourhood marker-link), then “66 Aktivitäten an diesem Ort” in Black 0.875rem. The close button sits top-right. A 2px ink rule closes the head.
  - List: the next dates, sorted by start. Each row is at least 56px: a 6.25rem column with the date in Black and the time in Regular (0.875rem, tabular figures), the title in Black 1rem versal, a small ink arrow. Rows are divided by the 22% ink hairline. Hover and focus fill the row with `{colors.primary-light}`. The list scrolls inside the card; a paper fade at its bottom shows there is more.
  - Footer under a 2px ink rule: a primary button “Alle 66 im GZ Wollishofen” with the arrow, to the Treffpunkt detail page, which already lists every Aktivität at that place. When the place is not a Treffpunkt, the button leads to the list filtered to that place.
  - Mixed types at one place: the Treffpunkt is the head, the Aktivitäten are the rows.
  - Considered and set aside: paging through full cards (“1 / 66”). It does not scale to the places that hold most Aktivitäten.
- **Wide (64rem+):** the card hangs right of the marker, joined by a 2px ink stem, centred on the marker vertically. Pin card 340px wide, Ort-Karte 400px wide and at most 520px high. If the space right of the marker is narrower than the card plus 48px, it opens to the left. The camera eases the marker into view if the card would cover it, and never under the top fade or the Filterleiste.
- **Narrow:** the card docks at the bottom above the Filterleiste, 16px from the sides; the Ort-Karte is at most 400px high. The camera moves the marker into the free map above the card. Swiping the card down closes it.
- **Closing:** the close button, Escape, a click on empty map, or the Back button. A click on another marker replaces the card.
- **Accessibility:** the card is a non-modal dialog (`role="dialog"`, `aria-labelledby` its title). On open, focus moves to the title link (pin card) or the first row (Ort-Karte); Escape and the close button return focus to the map container. An `aria-live="polite"` line announces “Muraltengut, Treffpunkt” or “GZ Wollishofen, 66 Aktivitäten”. The card list under the map stays the keyboard and screen-reader path to every entry.
- **URL:** `?karte=voll&auswahl=<entity id>` for a pin, `&auswahl=ort-<treffpunkt id>` for a stack. A shared link opens full screen with the card, and Back closes the card first.

#### Start and Kreis hero map

Decided 2026-11-04: the map moves from the end of the start page and the Kreis landing page to the top, replacing the circle collage as the hero.

- **Wide (64rem+):** the map is 620px high, full-bleed behind the header. The text column sits left on paper (start 700px wide, title at 176px; Kreis 480px, title at 226px) and the map shows through on the right. Three fades: top, solid paper to 110px and clear at 190px; bottom, clear from 540px into paper at 620px; sideways, solid paper to 700px (Kreis 640px), 60% at +80px, clear at +180px. The camera uses `padding.left` 760 so the pins sit right of the text. Start shows the whole city (pitch 52°), Kreis its Quartiere outlined (pitch 58°).
- **Narrow:** text on top, starting 1.5rem under the logo like every page title, the map under it as a 480px strip (start 504px) with the top fade solid to 296px (Kreis 214px), clear 44px later.
- **Hero title on one line:** see Hero in Typography (`white-space: nowrap`, at most 3.5rem from 64rem, 1.75rem at the narrowest). The start title keeps its primary-light marker; the Kreis chooser (“Was läuft im”, select, Weiter) stays under the text.
- **Legend:** under the text, 556px from the top (narrow 518px): a 20px type-colour dot with a 2px ink ring, the type name in Black 0.875rem and the count in Regular. Start and Kreis list only the types that have pins on the map, and the number is that pin count.
- “Karte vergrössern” opens the same full screen and hides the hero title, lead and legend. There the Filter-Blatt gains the “Was” section.
- **Open data issues:** one Aktivität is geocoded at 47.948° N, about 60 km north of the city, so it sits outside the zoom-out limit; at city zoom the three cluster sets overlap heavily (clustering per Kreis at low zoom is worth testing).

### Filters (filter sentence, Filterleiste, Filter-Blatt)

Decided 2026-11-04 on the same canvas. Treffpunkte and Aktivitäten (Karte and Agenda) filter the same way. On those pages this replaces FilterBar, the chip bar above the footer and AnsichtNav. Ressourcen use the same sentence and Filter-Blatt with Ort only (see Ressourcen). Built 2026-11-05.

Shipped beside the canvas, on purpose:

- The sentence says «im Kreis N». The canvas says «in Kreis N». Quartier stays «in Enge», no place stays «in ganz Zürich».
- Ansicht on Aktivitäten is Karte, Agenda, and Liste. The canvas shows Karte and Agenda only. Liste is there because the header no longer carries the view switch.
- Escape, the close control, and a click on the backdrop close the sheet and return focus.
- The badge counts filter groups (place, categories, time, search text). Enge plus one category is 2. The canvas counts each label, so the same state is 3.

- **Filter sentence:** directly under the header, the page says what it shows, as one sentence, and that sentence is the visible `h1`:
  - Treffpunkte Karte: “18 Treffpunkte in [Enge] zum [Spielen]”
  - Aktivitäten Karte: “142 Aktivitäten in [Kreis 2] zu [allen Themen]”
  - Aktivitäten Agenda: “Aktivitäten in [Kreis 2] ab [heute] zu [allen Themen]” (no count, it depends on the date)

  Black uppercase, 2.25rem / 1.05 from 64rem; top at 136px at every width (narrow: 1.5rem under the logo); below 64rem 1.875rem on Karte and 1.5rem on Agenda; `text-wrap: balance`. Each bracketed value is a link with a `{colors.primary-light}` slab (padding `0 0.18em 0.04em`, no underline, `white-space: nowrap`) and an ink down-arrow. It carries `aria-haspopup="dialog"` and a full accessible name (“Ort ändern: Enge, Kreis 2”), and opens the Filter-Blatt on that section only (Ort, Datum, Thema). Hover: primary fill; focus: the 3px ink ring.
  - **Phrases:** the count is the live result count (singular “1 Treffpunkt”). Ort: the Quartier if one is chosen, else “Kreis N”, else “ganz Zürich”. Date: “heute”, “morgen”, “am Wochenende”, “ab Do 5.11.”. Kategorie: a new per-category field in `kategorien.yml` (for example `satz: zum Spielen`, `zum Lernen`, `zum Essen`); none chosen: “zu allen Themen”; two or more: “zu N Themen”.
- **Filterleiste:** a paper bar sticky to the bottom of the viewport (1px ink-mix hairline above, no shadow) that rests above the footer. Left, the primary button “Filter” with the sliders glyph and a badge for the number of active filters (24px paper circle, 2px ink ring, Black 0.75rem, accessible name “3 Filter aktiv”). No summary text and no result count next to it (removed 2026-11-29: the filter sentence above already says what is chosen and how many). Aktivitäten only: right-bound, the secondary button “Auf Karte anzeigen” with the expand glyph of “Karte vergrössern”. It links to the Karte with `?karte=voll`, so from Agenda it lands on the full-screen map; on the Karte page it opens the full-screen map in place. It hides while the map is full screen. It keeps the `scroll-padding-bottom` behaviour of the old bar and hides while the mobile menu is open. A coloured, louder version of the bar (Alternative 1) was considered and set aside; the sentence carries the visibility.
- **Filter-Blatt:** a dialog (`role="dialog"`, `aria-modal="true"`) that is also a GET form. Wide: 760px, centred, rising from the bar to 96px under the top, 2px ink frame without the bottom edge. Narrow: from the bottom over the full width, 2px ink top edge, scrolls inside while its footer stays put. Title “Aktivitäten filtern”, “Treffpunkte filtern” or “Ressourcen filtern” (“Filter” when no type is chosen); sections separated by 1px ink-mix hairlines, headings Black 0.875rem uppercase. The order is fixed and sections that do not apply drop out:
  1. **Was** (start and Kreis full screen only): Aktivitäten | Ressourcen | Treffpunkte
  2. **Nach Datum filtern** (Agenda only): Heute | Morgen | Wochenende | Anderes Datum … (native date input, `min` = today)
  3. **Nach Kreis/Quartier filtern:** Ganze Stadt; “Kreis 1” to “Kreis 12” as a grid (3 columns narrow, 6 in the sheet); then “Quartier im Kreis N wählen” with the Quartiere of the chosen Kreis
  4. **Nach Thema filtern:** the same square boxes as the other options (2px ink frame, the category icon left of the name; a chosen Thema takes the type fill), multiple choice. Lernen uses an open book.

  Opened from a value in the filter sentence, the sheet shows only that section, with its heading as the title; “Zurücksetzen” resets that section only, and on wide screens the sheet hugs its content at the bottom edge. The Filterleiste button always opens the whole sheet.

  Options are 2.75rem rectangles with a 2px ink frame, Black 0.875rem uppercase; pressed is primary fill (`aria-pressed`). Footer row under a 2px ink rule: “Alles zurücksetzen” (narrow: “Zurücksetzen”) as a text link on the left, the primary “Anzeigen” on the right, which with JS counts live (“18 Treffpunkte anzeigen”). Choices apply only on Anzeigen. Without JS the form submits to today's filter URLs. Escape closes the sheet and returns focus to the button or sentence link that opened it.
- **Narrow header on Karte and Agenda:** logo and menu only; AnsichtNav leaves the header; the Filterleiste button “Auf Karte anzeigen” takes Aktivitäten to the map (the Filter-Blatt no longer has an Ansicht section, removed 2026-11-29).
- **Agenda day rail:** stays on the page, directly under the filter sentence (wide 204px, narrow 208px). It jumps within the shown week and does not filter; choosing the start date moves to “Ab wann”.

### Abo am Filtersatz

Decided 2026-11-12 on the canvas “Chreis+ Abo · Varianten” (variant A). Built 2026-11-12. Where the filter sentence is the `h1` (Treffpunkte and Aktivitäten, Karte and Agenda), the Abo starts at the sentence instead of a closing panel at the end of the page.

- **Button:** “Diese Auswahl abonnieren” with a bell, a secondary button (paper, 2px ink, 2.75rem, Black 0.875rem, written case). From 64rem it sits right of the sentence, bottom-aligned with its last line. Below 64rem it moves into the header as a bell-only square (2.75rem, 2px ink, accessible name “Diese Auswahl abonnieren”) left of the menu button, and the sentence stands alone; both open the same Abo sheet. Pressed (`aria-expanded="true"`) and hover take primary fill. The sentence and the button share the wrapper `.satz-kopf`, which carries the page position (Karte: absolute over the strip; Agenda: the day-rail rhythm).
- **Popover:** with JS the Abo panel moves into a `<dialog>` (`showModal`). Wide: 30rem, right-aligned under the button with a 14px gap and a 2px ink nose, transparent backdrop, page scroll locked. Narrow: a sheet from the bottom over the full width with a 2px ink top edge, like the Filter-Blatt, and a 24% ink veil. Escape, the close control and a click outside close it and return focus to the button. Without JS the button is a link to the panel, which stays at the end of the page.
- **Content:** title “Nichts verpassen” (no hits: “Benachrichtige mich, wenn etwas dazukommt”), then “Du abonnierst **Aktivitäten im Kreis 4 zum Spielen**”: the filter sentence without the date, because time never belongs to an Abo. One row per channel, each a 2.75rem ink-framed icon, a Black uppercase 0.875rem label and one sentence on what happens:
  - **Im Kalender** (Aktivitäten only): “Alle passenden Termine erscheinen in deinem Kalender und bleiben von selbst aktuell.” Primary “Kalender abonnieren” (`webcal://`), then a small line with the address for Google Kalender (JS copies it).
  - **Per Mail:** “Wir schreiben dir, wenn Neues dazukommt.” E-Mail field, Wöchentlich (preselected) / Monatlich, primary “Bestätigungslink senden”, then “Kein Konto nötig. Jede Mail hat einen Link zum Abbestellen.”
- Pages without the sentence (Liste, hubs) keep the same panel at the end of the page, inline; the scope line says “Ändere die Filter …” instead of “Ändere den Satz oben …”.

### Marker-link (signature)

Text-marker swipe on **every** Eintrags-Karte in the grid, detail Quelle (and matching detail outbound links), and the start title. The map pin card has none: the map already shows the place (see Map selection). The brush is a layer behind the letters (`::before`, `z-index: -1`); the glyphs stay solid ink and are not masked. Fill is `--color-primary` at 40% opacity, everywhere: cards, detail Quelle and the start title. There is no per-neighbourhood colour assignment any more. The card mark is the neighbourhood name as text, Regular 400, and does not link to the Kreis page. The start title stays Black. Detail Quelle stays a real link. The fill is a self-hosted fibrous brush mask (`marker-brush.svg`, SVGBox pen-brushes brush-1): even-odd bristle holes so paper shows through the stroke, rough edges. No underline at rest or hover. Hover: slight brightness lift. Focus on links: 2px ink outline (WCAG 1.4.1 — colour is not the only cue). Do not load brush artwork from a foreign host.

### Logo

The two-line **chreis / plus** mark of November 2026 with the smiling plus circle (`instance-zuerich/theme/assets/logo.svg`; paper variant `logo-paper.svg` for dark grounds such as photos). Letters, plus and smile `#1D1D1B` as delivered, circle `#7EC8E6` (the file's value of primary). Colours are SVG attributes, not a `<style>` block, so the file survives sanitising and `<img>` use. It replaces `logo-full.png`, `logo-wordmark.png` and `logo-accent-mask.png`. The circle is always primary: no per-type and no per-season tint, so the accent mask and `brand.logo_accent` go. Width 8rem in the wide header, 8.5rem on mobile, 10.5rem / 9.375rem in the footer (standard variant on the light-blue ground). Keep the mark on-host; never redraw it, recolour the circle, or set it in another face.

## Do's and Don'ts

### Do:

- **Do** keep the surface quiet and let listing content (photos, titles, marker-links) supply energy.
- **Do** use the type colours only for Aktivität / Ressource / Treffpunkt identity (map markers included), and primary for every action, current choice and highlight.
- **Do** give every map with more than one type a visible legend, and name the type in text in popups and cards.
- **Do** keep all filters of a Karte or Agenda in the one Filter-Blatt, reachable from the Filterleiste and from each value of the filter sentence.
- **Do** put ink on every brand fill, and use ink wherever something must read on paper.
- **Do** keep a marker-link (primary at 40%) on every grid card and on detail Quelle, with a focus outline, never an underline. The map pin card has no neighbourhood marker.
- **Do** self-host Roboto Regular + Black (`woff2`, `font-display: swap`) and every other asset (scripts, tiles, icons, the logo SVG) on our hosts.
- **Do** design mobile first: menu control on the logo row below `64rem`, three type overview links from `64rem`, wrapping filter links, icon AnsichtNav, cards that can stand in one column.
- **Do** use ink `#000000`, paper white, and muted `{colors.muted}` as the neutrals.
- **Do** send Ressourcen from the header to the sectioned Ressourcen page, and every Ressource link to the Ressource's own website.
- **Do** follow the Image Cascade Rule; a Ressource card has the type strip and no media. Eintrags-Karten and the Aktivität and Treffpunkt detail banner show the logo smiley.
- **Do** put Aktivität date, time and recurrence in the type strip of the title plate, not in the description paragraph.
- **Do** keep a 2px ink frame on every action button face: primary is primary fill with ink content and hovers to paper fill; secondary is paper fill and hovers to primary. Cross-fade in 180ms.

### Don't:

- **Don't** bring back seasons, `active_season`, or any rotating palette.
- **Don't** create darker "text on paper" variants (`-text` tokens) of primary or the type colours.
- **Don't** put category icons or category chips on Eintrags-Karten.
- **Don't** set paper text or a paper illustration on a brand fill.
- **Don't** underline marker-links; the brush fill is the highlight. Focus uses outline.
- **Don't** load Google Fonts, serif faces, or any font/script/tile/cookie from a foreign host.
- **Don't** treat the desktop mockup mega-menu (three always-open columns) as the mobile or default system.
- **Don't** invent a FILTER mega-dropdown from the desktop comps, and don't scatter filter controls over Karte and Agenda again: one Filterleiste, one Filter-Blatt, one sentence.
- **Don't** revive two-letter oversized graphics or Ressource photos.
- **Don't** invent testimonials, partner logos, usage numbers, or extra public locales.
- **Don't** add drop shadows (beyond the Eintrags-Karte hover offset), cut-corners, pills, a third Roboto cut, or a second type family to “enrich” the quiet atlas.
- **Don't** format Aktivität when as a combined `DD.MM.YYYY HH:MM` body paragraph.
- **Don't** hover the primary button to an ink fill or wash any button toward grey; the hover is the other face of the pair.
- **Don't** put a type symbol on map markers, or mix types in one cluster.
- **Don't** frame the map or float it as a card; let the closed strip take page gestures.
- **Don't** tint the logo circle by type.
- **Don't** underline the card title on hover; the hover is the primary offset, the arrow fill and the lift.
