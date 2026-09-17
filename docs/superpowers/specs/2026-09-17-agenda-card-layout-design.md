# Agenda and related-activity card layout

**Date:** 2026-09-17  
**Status:** draft for review  
**Amends:**

- `docs/superpowers/specs/2026-09-01-block2.7-agendaansicht-design.md` §3.11 — occurrence presentation on `/de/agenda/…` is **list photo-cards in the day grid**, not compact title+time rows. Occurrence expansion, windows, past partition, FilterBar, Stand, Abo, and JSON-LD stay as 2.7 shipped them.
- `docs/superpowers/specs/2026-09-10-card-body-distill-design.md` — drop the non-goal “Agenda stays compact day-rows / do not replace with photo-cards” for this surface. Card **body** (title, optional description, hostname marker-link; no place/category text/times in the body) still applies. The new chrome is an overlay on the photo, not a body field.
- `docs/superpowers/specs/2026-08-29-block2.3-detailseiten-design.md` §3.4 related groups — Treffpunkt **Aktivitäten** related slot is no longer a title-sorted entity list. It is a **mini-agenda** of remaining occurrences (4 Zürich weeks from the daily build clock), grouped by date, one card per occurrence. Related **Ressourcen** stay as today.

Hard rules unchanged: `core/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Browse and detail stay usable **without JavaScript**. WCAG 2.2 AA + APCA per season.

Visitor mode for this surface: **Operate** (scan “what happens when”).

---

## 1. Goal

A person scanning Agenda (and Aktivitäten on a Treffpunkt detail page) sees the same Eintrags-Karte as Liste, in the same 3/2/1 grid, still grouped by calendar day. Each occurrence card shows **start and end clock times in a small type-coloured box on the photo, top-right**. Category chips stay top-left. The card body stays paper, like Liste.

Success is the acceptance tests in §8, run offline in CI.

---

## 2. Non-goals (this slice)

- Changing filter dialect, `windowFor` agenda/list/map facets, RRULE expansion, or past partition rules
- Time overlay on Liste, Karte, Ressourcen cards, or Treffpunkt cards
- Exploding related Aktivitäten on Aktivität or Ressource detail (those pages do not list sibling Aktivitäten)
- Converting Treffpunkt detail to SSR / request clock
- A “Vergangene anzeigen” disclosure on Treffpunkt detail
- New type colours, shadows, fonts, or a second card family
- Putting times back into the card **body**
- Map viewport cards, geocoder, or minimap work in flight

---

## 3. Decisions

| Topic | Choice |
|---|---|
| Agenda grouping | Keep `section.agenda-day` per Zurich calendar day of `occurrence.start` |
| Agenda item | One `EntryCard` per **occurrence**, not per entity |
| Same-day sort | Unchanged: `occurrence.start`, then slug (already in `agendaRows`) |
| Grid | Each day’s `<ul>` uses `class="eintrags-liste"` (3 / 2 / 1 columns, same breakpoints as Liste). A day with one event is one left-aligned card, not stretched |
| Headings | Day `h2` with `<time datetime={dayKey}>`; cards `heading="h3"` |
| Past on Agenda | Unchanged `<details class="agenda-past">`; same cards inside |
| Empty remaining | Unchanged `Keine Einträge.` |
| Overlay placement | Top-right of `.entry-card__media`, `0.75rem` inset (same as chips) |
| Overlay fill / text | `--marker-bg` / `--marker-text` (season × type pair; APCA already gated). Agenda is Aktivitäten-only so this is the Aktivität pair |
| Overlay shape | Cut-corner (`0 0.75rem 0.75rem 0.75rem`), Black 900, `0.875rem`, tabular nums |
| Overlay copy (day-grouped) | `HH:MM` or `HH:MM–HH:MM` (de-CH, 24h, Europe/Zurich). Missing `ende`: start only. Overnight: both clocks; card stays on the start day’s group |
| Markup | Real `<time datetime>` ISO for start and end; box is not a link (`pointer-events: none`) |
| Chips | Stay top-left; unchanged |
| Card body | Unchanged from card-body-distill |
| Liste / Karte | `EntryCard` without overlay prop |
| Treffpunkt related Aktivitäten | Mini-agenda, §5 |
| Treffpunkt related Ressourcen | Unchanged entity cards, title sort, no overlay |
| Component | Optional overlay on existing `EntryCard`; do not duplicate card markup |

---

## 4. Architecture

```
agendaRows / related occurrence rows
        │
        ▼
agendaDayGroups → section.agenda-day
                      ul.eintrags-liste
                        EntryCard(model, heading, timeOverlay?)
```

**`EntryCard`:** add an optional `timeOverlay` prop. When absent or null, markup and CSS match today (Liste, Karte, Ressourcen, Treffpunkt cards). When present, render the box inside `.entry-card__media` after chips.

```ts
type CardTimeOverlay = {
  startIso: string;
  startVisible: string;
  endeIso: string | null;
  endeVisible: string | null;
};
```

A small helper (e.g. `timeOverlayForOccurrence(occurrence, timeFormatter)`) builds that from `{ start: Date; ende: Date | null }`. Visible strings are Zurich `HH:MM` only. ISO strings stay `toISOString()` as agenda rows do today.

**Shared day list:** extract the repeated day-group markup (heading + `eintrags-liste` + cards) so Agenda remaining, Agenda past, and Treffpunkt related Aktivitäten do not triplicate it. Keep partition (remaining vs past) in the pages.

**CSS:** add `.entry-card__time` in `liste.css`. Do not keep `.agenda-day article` compact-row rules once rows are gone. Keep `.agenda-day` day rule (2px Aktivität top border) and `.agenda-stand` / `.agenda-past`.

Stretched title link stays. Overlay and chips use `pointer-events: none` so the detail hit target still covers the photo. Overlay `z-index` sits with the chips (above the image, below or equal to the title `::after` so it does not steal clicks).

---

## 5. Treffpunkt related Aktivitäten (mini-agenda)

`de/treffpunkt/[slug].astro` stays **static** (`getStaticPaths`). Clock is `resolveBuildInstant()`, not `resolveNow()`.

1. Resolve related Aktivität entities as today (`relatedAktivitaeten`).
2. If that set is empty, **omit** the Aktivitäten section (unchanged).
3. Build window **next 4 Zürich weeks**: half-open `[today midnight, today+28 days midnight)` from `buildInstant`. New helper next to `windowFor` (do **not** add a `BrowseMount`). Name it for this use (e.g. `relatedAktivitaetenWindow(now)`).
4. `agendaRows(related, window)` then `remainingWindow` + `partitionAgendaRows` (or equivalent): **drop past-in-window**. No `<details class="agenda-past">` on detail.
5. If remaining rows are empty: keep `<h2>Aktivitäten</h2>` and show `Keine Termine in den nächsten 4 Wochen.`
6. Else: `agendaDayGroups`, same card grid and clock-only overlay as Agenda (date is in the day heading).

Same Aktivität with two remaining occurrences → two cards. JSON-LD / related-entity lookups stay entity-based; do not explode JSON-LD.

Ressourcen section: no change.

---

## 6. Accessibility

- Day headings and clock times are real text, not colour-only.
- `<time datetime>` on day key, start, and end (when present).
- Overlay contrast uses the existing marker pair (already APCA-checked per season).
- Keyboard: still two tab stops on a card (title → hostname). Overlay is not a third control.
- No JavaScript required. No foreign hosts.

---

## 7. Error / edge cases

| Event | Result |
|-------|--------|
| Occurrence with `ende === null` | Overlay shows start `HH:MM` only |
| Overnight span | Overlay shows both clocks; grouped under start’s `dayKey` |
| Tint card (no photo) | Overlay still top-right on the type-tint media |
| Liste / Karte `EntryCard` | No overlay |
| Treffpunkt with related Aktivitäten, none remaining in 28 days | Heading + empty sentence in §5 |
| Treffpunkt with no related Aktivitäten | Omit section |
| Unparseable / display-only `wiederholung` | No occurrences (existing 2.7 rules) |

---

## 8. Testing

No network. Freeze `buildInstant` where HTML depends on the window.

**Unit**

- `relatedAktivitaetenWindow`: 28 Zürich days, exclusive end, from a frozen instant (including a time after noon — window starts at that calendar day’s midnight).
- `timeOverlayForOccurrence`: start+end; start only; visible is `HH:MM` not `DD.MM.YYYY`.
- EntryCard source: overlay markup present only when `timeOverlay` is passed; Liste template does not pass it.

**Agenda SSR / build (extend existing)**

- Keep ISO `<time datetime="…">` for the fixture occurrence (e.g. `2026-09-01T08:30:00.000Z`).
- Keep `<details class="agenda-past">` / `Vergangene anzeigen (n)` / `Keine Einträge.`
- Assert `class="eintrags-liste"` inside `agenda-day`, `class="entry-card"`, and overlay times (visible `HH:MM` plus `datetime`).
- Same-day order: earlier start still first.
- Weekly fixture still explodes only inside the agenda window (2.7).
- Abo panel still after agenda-day content.

**Treffpunkt detail build**

- Park (or equivalent) HTML: Aktivitäten section uses day headings + `eintrags-liste` + overlay, not a title-sorted entity-only list.
- Frozen build where the weekly related Aktivität has a remaining occurrence in 28 days: that occurrence’s start `<time datetime>` is present.
- Frozen build where related Aktivitäten exist but all occurrences are past relative to `buildInstant` (or outside the 28-day window): `Keine Termine in den nächsten 4 Wochen.`
- Ressourcen section still has `EntryCard` without overlay.
- Aktivität detail Treffpunkt card: no overlay.

**Regression**

- Liste HTML still has no occurrence overlay / no `entry-card__time`.
- `relatedAktivitaeten()` helper still returns entities (unit test on slugs); HTML presentation is what changes.

---

## 9. Files (expected)

| Path | Change |
|------|--------|
| `core/web/src/components/EntryCard.astro` | Optional overlay on media |
| `core/web/src/styles/liste.css` | `.entry-card__time`; day lists use `.eintrags-liste`; drop compact row article rules |
| `core/web/src/components/AgendaSeite.astro` | Cards + overlay; shared day list |
| `core/web/src/pages/de/treffpunkt/[slug].astro` | Mini-agenda related Aktivitäten |
| `core/web/src/lib/zeit/windows.ts` (or neighbour) | `relatedAktivitaetenWindow` |
| New small helper + optional `AgendaDayGroups.astro` | Overlay DTO + shared day markup |
| `DESIGN.md` | Cards: agenda/detail occurrence overlay, top-right, marker pair; agenda is not compact rows |
| Tests listed in §8 | |

Do not edit `core/src/chreisplus/`. Do not import `instance-zuerich`.

---

## 10. DESIGN.md note

Update the Cards / Containers bullet that says agenda rows use a hairline and that place/times are not on the card: times appear **only** as this photo overlay on Agenda and on Treffpunkt related Aktivitäten. Body still has no times. No drop shadow. Paper card background unchanged.
