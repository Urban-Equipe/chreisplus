# Highlight carousel

**Date:** 2026-09-28  
**Status:** draft for review

Hard rules unchanged: `core/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. The banner stays usable **without JavaScript**. WCAG 2.2 AA + APCA per season. No foreign hosts. No new highlight fields.

---

## 1. Goal

The start-page and Kreis highlight slot is a full-width carousel. The centred slide shows the entry’s chips, image, title, and description on that entry’s seasonal type colour. The previous and next slides peek on either side, same content, muted and fading toward the outer edge. A slide stays 4 seconds, then the next one centres. Clicking or swiping a neighbour centres it. There are no Zurück / Weiter buttons.

Success is the acceptance tests in §8, run offline in CI.

---

## 2. Non-goals

- Changing which entries are chosen, the seven slots, the tip window, pinning, or blocking
- A source line, external URL, or any new field on `HighlightCard`
- A visible pause button, dots, or autoplay faster or slower than 4 seconds
- Restyling the tiles, Stadt / Food links, or anything below the highlight slot
- A second carousel implementation that swaps one centre stage in script

---

## 3. Decisions

| Topic | Choice |
|---|---|
| Mechanism | Keep `HighlightBanner` and the scroll-snap track. Change layout, wrap, and the timer |
| Slide width | `86%` of the track below `64rem`. `68%` from `64rem` up. Neighbours share the rest and peek |
| Fill | Slide background is `var(--color-type-aktivitaet \| ressource \| treffpunkt)` for that card’s `typeKey` |
| Foreground | Title and description use a new `--color-type-*-on-fill` token |
| Chips | Category, when present, then the label (`Tipp` or `Zufallstreffer`). Paper background, ink text |
| Image | Inset, not edge to edge. No image element when `imageSrc` is null |
| Neighbour content | Visible. Content opacity `0.45`, masked from opaque at the edge nearer the centre to transparent at the outer edge of the track. The fill stays opaque |
| Centre | Content opacity `1`, no fade. The whole centred slide is the only link |
| Wrap | With 2 or more slides, the peek before the first is the last, and the peek after the last is the first |
| One slide | No peek, no timer. The slide is the link |
| Zero slides | Render nothing |
| Move | Click or tap a neighbour centres it and does not follow its link. Swipe is native horizontal scroll. Arrow keys do the same while focus is inside the section, and they wrap |
| Timer | 4000 ms from the moment a slide settles in the centre. It does not run while the pointer is over the carousel or focus is inside it. A click, swipe, or arrow key starts a fresh 4000 ms once the pointer and focus have left |
| Reduced motion | No timer. Scroll snap is `instant` |
| No JavaScript | Real slides only, all fully opaque, all links work, horizontal scroll, no timer, no clones |
| Tabs and name | Only the centred link is a tab stop. Other real slides and clones are `aria-hidden` and not tabbable. The section keeps `aria-label="Hervorhebungen"` |

---

## 4. Layout

`StartHighlight` and `KreisHighlight` keep rendering `HighlightBanner`. The banner is a `section.highlight` with an `ol.highlight-track`. Each real entry is one `li`.

The track scrolls on the inline axis, snaps each slide to the centre, and hides the scrollbar. Zurück and Weiter are removed from the markup.

Each slide’s fill is the seasonal type colour. On top, centred and stacked:

1. The chips
2. The image, when the card has one
3. The title
4. The description, when the card has one

The centred slide’s link wraps that stack. Neighbours use the same markup so the no-JS scroll shows every entry.

Content opacity follows which slide is centred. The centred slide is opacity `1` with no mask. Every other slide’s content is opacity `0.45`, with a mask from opaque at the edge nearer the centre to transparent at the outer edge of the track. The fill is not masked and not faded. The change happens with the scroll, not as a second animation.

Below `64rem` each slide is `86%` of the track. From `64rem` it is `68%`. One slide is `100%` and does not peek.

---

## 5. Movement

`stepIndex` wraps when `count >= 2`:

- `stepIndex(6, 1, 7)` is `0`
- `stepIndex(0, -1, 7)` is `6`
- `stepIndex(0, 1, 1)` is `0`
- `stepIndex` with `count <= 0` is `0`

`highlightScrollBehavior(true)` stays `"instant"`. `highlightScrollBehavior(false)` stays `"smooth"`.

When `count >= 2`, the script inserts a clone of the last slide before the first and a clone of the first slide after the last. Clones are not links, not tabbable, and `aria-hidden`. They exist so the end peeks show real content. A step that wraps scrolls the adjacent clone into view. When scrolling settles on a clone, the script jumps instantly to the matching real slide. Scroll events before the destination is the nearest snap do not change the centred slide or restart the timer. Clicks on a clone centre that real slide. The click decision uses the same index as the centred mark.

The script marks the centred real slide. Only that slide’s link is in tab order. The other real slides are `aria-hidden` and not tabbable until they are centred. A click on a non-centred slide, including a clone, centres it and does not navigate. A click on the centred link navigates.

Arrow Left and Arrow Right, while focus is inside the section, move one slide and wrap. The track stays focusable.

`HIGHLIGHT_ADVANCE_MS` is `4000`. The timer starts when a slide has settled and both of these are false: the pointer is over the section, focus is inside the section. Either one being true stops the timer. When both become false, a new 4000 ms interval starts. Reduced motion never starts it. `count < 2` never starts it.

---

## 6. Colour token

`buildTypeColors` gains `onFill`, set with the existing `pickMarkerText(fill, ink, paper)`. That prefers ink or paper, whichever clears APCA Lc 60 and WCAG 4.5:1 against the fill, otherwise the higher Lc of the two. No mixed third colour.

`themeToCssVars` emits `--color-type-${typeKey}-on-fill`. The banner sets the title and description color from the slide’s type. Chips do not use this token.

---

## 7. Edges

- No `imageSrc`: no `img`. The text sits on the fill.
- A broken image URL is left to the browser. No fallback UI.
- Two slides: both peeks are the other slide.
- The selection tests and `HighlightCard` shape stay. This slice does not assert a source URL.

---

## 8. Tests

Offline, in the existing web test run:

- `stepIndex` wraps, including the one-slide and empty cases in §5. The old clamp assertions are replaced.
- `HIGHLIGHT_ADVANCE_MS` is `4000`.
- A pure `timerRuns({ count, pointerInside, focusInside, reducedMotion })` is true only when `count >= 2`, motion is not reduced, the pointer is outside, and focus is outside.
- The mount test no longer looks for `[data-highlight-dir]`. A neighbour click centres that slide and does not follow the link. A swipe still updates the centred index.
- Banner markup has no Zurück / Weiter. With the script unrun, every real slide is a link and none are `aria-hidden`.
- `onFill` for all four seasons and all three types matches `pickMarkerText`, and `--color-type-*-on-fill` is present in the emitted CSS.
- Existing selection, card, and snapshot tests stay green without a new card field.

---

## 9. Files

- `core/web/src/components/HighlightBanner.astro`
- `core/web/src/styles/highlight.css`
- `core/web/src/scripts/highlight-scroller.ts`
- `core/web/src/scripts/highlight-scroller-client.ts`
- `core/web/src/lib/theme/hex.ts`
- `core/web/src/lib/theme/types.ts`
- `core/web/src/lib/theme/css-vars.ts`
- `core/web/src/lib/theme/apca-pairs.ts`
- `core/web/test/hervorhebung.test.ts`
- Theme unit tests that already cover `buildTypeColors` and `themeToCssVars`
