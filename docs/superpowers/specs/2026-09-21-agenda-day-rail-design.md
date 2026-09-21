# Agenda day rail

**Date:** 2026-09-21  
**Status:** draft for review  
**Amends:**

- `docs/superpowers/specs/2026-09-01-block2.7-agendaansicht-design.md` — on `/de/agenda/…`, `zeit` is no longer a filter. The mount always shows the next seven Zurich days. FilterBar **Heute** / **Dieses Wochenende** become in-page hashes. **Diese Woche** is omitted on Agenda only. Incoming `zeit/heute|wochenende|woche` paths **302** to the stripped Agenda URL (plus a hash for heute / wochenende). Sitemap no longer emits Agenda `zeit/…` locs. Empty remaining days are seven sections, not one page-level `Keine Einträge.`
- `docs/superpowers/specs/2026-09-17-agenda-card-layout-design.md` — day `h2`s, photo-cards, past disclosure, Stand, Abo, and JSON-LD stay. This slice adds a sticky weekday rail above the remaining day sections.

Hard rules unchanged: `core/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Browse stays usable **without JavaScript** (hashes + sticky CSS; the dial is progressive enhancement). WCAG 2.2 AA + APCA per season. No foreign hosts.

Visitor mode for this surface: **Operate** (scan “what happens when”).

---

## 1. Goal

A person on Agenda can jump to any of the next seven Zurich days and see where they are in that week while scrolling. A full-width weekday rail sits above the first remaining date, then sticks to the viewport top. A one-slot ink/paper dial tracks scroll continuously (including between two days) and can be dragged to scrub the page.

Success is the acceptance tests in §8, run offline in CI.

---

## 2. Non-goals (this slice)

- Changing Liste / Karte `zeit` filters, windows, or FilterBar time links
- A day rail on Treffpunkt related Aktivitäten (mini-agenda stays as 2026-09-17)
- Changing occurrence expansion, past partition rules, card layout, or time overlay
- Free date range, ISO-week filtering on Agenda, or a “Diese Woche” jump
- Making the header sticky
- New type colours, shadows, fonts, pills, or a second type family
- Requiring JavaScript to read or jump to a day

---

## 3. Decisions

| Topic | Choice |
|---|---|
| Window | Agenda always uses the existing default: seven Zurich days from request-clock midnight (`zeit: null` in `windowFor`). `state.zeit` is not applied on this mount |
| Incoming `zeit` URLs | **302** to the same Agenda path with `zeit` stripped. Hash: `heute` → `#tag-{today}`; `wochenende` → `#tag-{next Saturday in the window}`; `woche` → no hash |
| Sitemap | Do not emit `/de/agenda/…/zeit/…` locs |
| Path helper | `agendaFilterPath` always serializes `zeit: null`. Header and AnsichtNav inherit the strip |
| FilterBar (Agenda) | **Heute** and **Dieses Wochenende** are same-page hashes (`#tag-…`). **Diese Woche** is not rendered. Category and quartier stay URL filters |
| FilterBar (Liste / Karte) | Unchanged: three `zeit` URL toggles |
| Page order | Header → h1 → FilterBar → Stand → `agenda-past` (if any) → **day rail** → seven remaining `section.agenda-day` → Abo → footer |
| Remaining days | Always seven sections for the window, even when a day has no rows. Empty section: existing day `h2` + `Keine Einträge.` Drop the page-level remaining empty paragraph; empty days cover it |
| Past | Unchanged disclosure **above** the rail. Past day groups do not get `#tag-…` ids. The dial never represents past days (clamp to day 0 if the viewport is above the first remaining section) |
| Headings | Unchanged `h2` + `<time datetime={dayKey}>` (`Montag, 21. September 2026`) |
| Rail labels | Desktop (`min-width: 64rem`): `Montag` … `Sonntag`. Below that: `MO` `DI` `MI` `DO` `FR` `SA` `SO` (fixed German pairs, not `Mo.` from Intl). Accessible name is always the long weekday |
| Anchors | `id="tag-{YYYY-MM-DD}"` on each remaining section; links `href="#tag-{YYYY-MM-DD}"`. `dayKey` is the existing Zurich `en-CA` date |
| Sticky | `position: sticky; top: 0` after its in-flow place. Header and FilterBar scroll away. Paper background; full content column. Day sections use `scroll-margin-top` equal to the rail height |
| Dial | One slot wide, ink fill, paper text. Second clipped copy of the labels inside the thumb (no `mix-blend`). Rectangular, min-height 2.75rem. Not type-colour (chrome, like AnsichtNav current) |
| Scroll mapping | Continuous. Progress through Friday’s section moves the thumb from Freitag toward Samstag; at Saturday’s section top it sits on Samstag. Clamp to first / last slot outside the remaining week |
| Drag | Pointer-drag on the thumb scrubs `scrollTop` via the inverse mapping. Clicking a weekday still follows the hash |
| No-JS | Sticky CSS + hash links work. No thumb, no drag |
| Reduced motion | Instant hash jumps (no smooth-scroll). Dial still tracks; no CSS slide transition on the thumb |
| Keyboard | Seven links are the tab path. Thumb is `aria-hidden`. Focus: 3px `--focus-color` outline, offset 2px |

---

## 4. Architecture

```
now (request clock)
        │
        ▼
agendaWeekDays(now)          → 7 Zurich Y-M-D keys + labels + hashes
        │
        ├─ AgendaDayRail     → sticky nav (7 links + dial slot)
        │
        └─ merge with agendaDayGroups(remaining rows)
                 │
                 ▼
           7× section#tag-YYYY-MM-DD.agenda-day
                 cards or “Keine Einträge.”

agenda-day-rail.ts (client, optional)
        scroll/resize → dialT in [0, 6] → translateX
        pointer drag  → inverse map → scrollTo
```

**`lib/agenda/week.ts`** (pure):

- `agendaWeekDays(now: Date): { dayKey, id, href, labelLong, labelShort }[]` — seven consecutive Zurich calendar days from today.
- `nextSaturdayDayKey(now: Date): string` — Saturday inside that window (today if today is Saturday; last of the seven if today is Sunday).
- `weekdayLabelLong` / `weekdayLabelShort` — `de-CH` long names; short map `{ Mon: "MO", … }`.

**`agendaFilterPath`:** serialize `{ ...state, zeit: null, page: 1 }`.

**Catch-all** `de/agenda/[...pfad].astro`: after a valid parse, if `state.zeit !== null`, return `302` with `Location` = `agendaFilterPath({ ...state, zeit: null })` plus the hash from §3. Then render `AgendaSeite` only for `zeit === null`.

**`AgendaSeite`:** always call `windowFor({ zeit: null, mount: "agenda", now })`. Build the seven remaining sections from `agendaWeekDays` merged with `agendaDayGroups(split.remaining)`. Include `AgendaDayRail` after past, before remaining sections. Load the client script the same way Suche/Karte do (self-hosted module, no foreign host).

**`AgendaDayGroups`:** accept an ordered list that may include empty days; set `id` only when the caller asks (remaining week yes, past no).

**`FilterBar`:** when `current === "agenda"`, Heute / Wochenende `href`s are `#tag-{dayKey}` from `week.ts` + `resolveNow()`; omit Diese Woche. Do not use `withZeit` on this mount.

**Dial math (normative):**

Let `tops[i]` be the document Y of remaining section `i` (`i = 0…6`). Let `anchorY = scrollY + railHeight` (the line just below the stuck rail).

- If `anchorY <= tops[0]`, `dialT = 0`.
- If `anchorY >= tops[6]`, `dialT = 6`.
- Else find `i` with `tops[i] <= anchorY < tops[i+1]`, `dialT = i + (anchorY - tops[i]) / (tops[i+1] - tops[i])`.

Thumb `translateX(dialT * slotWidth)`. Inverse drag: `clientX` → `dialT` → `anchorY` → `scrollTo(anchorY - railHeight)`. Recompute `tops` and `slotWidth` on resize.

HTTP clients that drop fragments on 302 still receive the full seven-day page; Heute then starts at the first remaining section (today). Wochenende without a fragment is the same page; Saturday remains a FilterBar / rail link.

---

## 5. Accessibility

- `nav aria-label="Tage"`.
- Each control is a real `<a href="#tag-…">` with `aria-label` set to the long weekday. Visible long/short strings are two `aria-hidden` spans toggled at 64rem.
- Thumb / clipped label layer: `aria-hidden="true"`, `pointer-events` only for drag on the thumb; links stay clickable.
- Keyboard users jump via the seven links, not via drag.
- Contrast: ink on paper and paper on ink (AnsichtNav pair). No season fill on the rail.
- `scroll-margin-top` so focused / hashed headings are not hidden under the sticky rail.
- No JavaScript required to jump or to read the week.

---

## 6. Visual (DESIGN.md)

Quiet atlas chrome: square slots, 1px ink-mix hairline on the rail’s block-end, no shadow, no pill. Ink fill + paper type for the dial, same idea as `ansicht-current`. Labels: Black 900, desktop long / mobile two-letter. Touch 2.75rem. Full width of `.page-shell--wide`.

Update DESIGN.md Navigation with this Agenda-only rail (not a new system component family). Do not add type-colour, rounded chips, or a third Roboto cut.

---

## 7. Error / edge cases

| Event | Result |
|-------|--------|
| Every remaining day empty | Rail + seven empty sections; no extra page-level empty paragraph |
| Mix of empty and full days | Empty days still have heading, id, and `Keine Einträge.` |
| Only past rows | Past disclosure above rail; seven empty remaining sections |
| Hash to empty day | Jump to that section’s heading |
| `#tag-…` for a date outside the window | Native no-op (no matching id) |
| Resize / orientation | Recalculate offsets and slot width |
| `prefers-reduced-motion: reduce` | Instant jumps; dial position updates without transition |
| Liste `zeit/heute` → AnsichtNav Agenda | Path without `zeit`; land at top of seven-day Agenda |
| Bookmark `/de/agenda/zeit/woche/` | 302 to stripped path, no hash |

---

## 8. Testing

No network. Freeze `now` / request clock where HTML or redirects depend on the calendar day.

**Unit**

- `agendaWeekDays`: seven keys from a frozen Zurich instant (including after noon — first day is that calendar date); ids `tag-YYYY-MM-DD`.
- `nextSaturdayDayKey`: weekday Mon–Sun fixtures (Sunday → Saturday is the last of the seven).
- Short labels are `MO`…`SO`, not `Mo.`.
- Scroll ↔ `dialT` mapping: clamp above first / past last; midpoint between two `tops` → `i + 0.5`.
- `agendaFilterPath` never contains `zeit`.

**Agenda SSR**

- Default `/de/agenda/` (and a category Agenda URL): exactly seven `section.agenda-day`, each with `id="tag-…"`, rail with seven links in weekday order.
- A frozen day with no remaining rows still emits that section and `Keine Einträge.`
- FilterBar: Heute / Wochenende hashes; no `Diese Woche`; no `zeit/woche` href.
- Past disclosure still before the rail when past rows exist.
- Day `h2` + cards / overlay unchanged from 2026-09-17.
- Abo panel still after remaining `agenda-day` sections.

**Redirects**

- `/de/agenda/zeit/heute/` → 302, `Location` path without `zeit`, fragment `#tag-{today}`.
- `/de/agenda/zeit/wochenende/` → 302 + `#tag-{saturday}`.
- `/de/agenda/zeit/woche/` → 302, no fragment.
- `/de/agenda/aktivitaet/zeit/heute/` keeps `aktivitaet` in the stripped path.

**Sitemap / regression**

- Agenda locs have no `zeit/` segment.
- Liste / Karte HTML still has Heute, Dieses Wochenende, **and** Diese Woche as `zeit/` links.
- Liste / Karte with `zeit` still filter (existing tests).
- Existing tests that requested `/de/agenda/…/zeit/…` as a **200** follow the redirect or switch to the stripped URL.

---

## 9. Files (expected)

| Path | Change |
|------|--------|
| `core/web/src/lib/agenda/week.ts` | Week keys, labels, Saturday, hashes |
| `core/web/src/lib/agenda/paths.ts` | Strip `zeit` |
| `core/web/src/lib/agenda/sitemap.ts` | Drop Agenda `zeit` locs |
| `core/web/src/pages/de/agenda/[...pfad].astro` | 302 when `zeit` set |
| `core/web/src/components/AgendaSeite.astro` | Always 7-day window; rail; merge empty days; client script |
| `core/web/src/components/AgendaDayGroups.astro` | Optional section `id`; empty day copy |
| `core/web/src/components/AgendaDayRail.astro` | Sticky nav + dial markup |
| `core/web/src/scripts/agenda-day-rail.ts` | Interpolation + drag |
| `core/web/src/components/FilterBar.astro` | Agenda hashes; hide Diese Woche |
| `core/web/src/styles/liste.css` (or a small agenda CSS file) | Rail, sticky, dial, short labels, scroll-margin |
| `DESIGN.md` | Navigation: Agenda day rail |
| Tests listed in §8 | |

Do not edit `core/src/chreisplus/`. Do not import `instance-zuerich`. Do not put the rail on Treffpunkt detail.

---

## 10. DESIGN.md note

Add the Agenda day rail under Navigation: seven square weekday links, sticky at `top: 0`, ink/paper interpolating dial, long names from 64rem, `MO`…`SO` below. Category chips remain the only circles.
