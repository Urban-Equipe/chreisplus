# chreisplus — Card body distill

Date: 2026-09-10  
Status: draft for review  
Depends on: Block 2.4 Liste, Block 2.7 Agenda, Block 2.9 reference layout.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Browse stays usable **without JavaScript**.

This spec does **not** change `CardModel` fields used outside the card (Abo still reads `place` / `quelleText`). Detail heroes keep **Quelle:**. Agenda stays compact day-rows, not photo-cards.

---

## 1. Goal

List, map, and related-entry cards show only title, optional description, and a hostname marker-link below the image. The whole card surface opens the detail page; the hostname remains a separate source link. Agenda same-day order stays start instant, then slug.

Success is the acceptance tests in §7, run offline in CI.

## 2. Non-goals

- Replacing agenda compact rows with photo-cards
- Changing detail-page Quelle copy, Abo digest markup, or Korrekturhinweis “Quelle:”
- New card chrome, colours, radii, shadows, or type families
- Removing category icon chips from card media
- Changing `capBeschreibung` (160 graphemes) or `quelleLinkText` (hostname)
- Changing `FilterState`, filters, or browse chrome
- Splitting `CardModel` or adding a compact/full card variant

## 3. Decisions

| Topic | Choice |
|---|---|
| Surfaces | `EntryCard` on Liste, Karte, and related lists on detail pages |
| Body below image | Title, description if any, hostname marker-link |
| “Quelle:” on cards | Removed. Detail heroes keep it |
| Hostname text | Unchanged: `quelleLinkText` (hostname, raw fallback) |
| Category chips | Stay on the photo; not links |
| Category text / place / times | Not rendered on the card |
| Whole-card click | Stretched title link to detail; no wrapping `<a>` |
| Hostname click | Source URL, above the overlay |
| Body gap | `0.25rem` (`spacing.2xs`); title and body type unchanged |
| Agenda sort | No production change; document same-day time order in tests |

## 4. Card body

`EntryCard.astro` body, in order:

1. Heading (`h2` or `h3`) with `<a href={model.href}>{model.title}</a>`
2. `<p>{model.beschreibung}</p>` only when `model.beschreibung !== null`
3. Hostname, when `quelleHref` and `quelleText` are both non-null: a `<p>` whose only child is `<a class="marker-link" href={model.quelleHref}>{model.quelleText}</a>` — **no** `Quelle:` prefix or other label text

Do not render:

- Category text `<ul>` (`model.categories`)
- Place (Treffpunkt name, address, web, org)
- Times / `wiederholung`

Media, tint, and `categoryIcons` chips stay as today. `CardModel` still computes `categories`, `place`, and `times` for Abo and existing unit tests.

## 5. Whole-card hit target

Keep `<article class="entry-card">`. Do **not** wrap the article in `<a>` (nested links with the hostname would be invalid).

CSS stretched-link:

- `.entry-card { position: relative; }`
- Title `<a>::after` is `position: absolute; inset: 0` against the article (title link stays `position: static` so the article is the containing block)
- Overlay `z-index: 1`; `.entry-card .marker-link { position: relative; z-index: 2; }` so hostname clicks go to `source_url`

Keyboard: two tab stops — title (detail), then hostname (source). Hovering the overlay uses the existing title underline (`text-decoration` on the title `a:hover` / `:focus-visible`). No new hover fill, shadow, or transform.

Category chips stay `<span>`s; clicks on the photo and chips activate the title link.

The current `.entry-card li > a { min-height: 2.75rem }` rule exists for category **text** links. Those links go away. Drop that selector from the hub/card grouping (keep `.hub-links > li > a`). The stretched title hit target is the card surface; do not inflate the hostname to 2.75rem (inline source citation).

## 6. Agenda sort

`agendaRows` already sorts by `occurrence.start.getTime()`, then `slugOf`, then occurrence index. Same Zurich calendar day, 10:00 already precedes 18:00.

No change to `core/web/src/lib/zeit/rows.ts`. Add a unit test: two Aktivitäten on the same Zurich day with different start times, slugs in reverse lexicographic order of those times; expect earlier time first.

## 7. Acceptance

- `EntryCard.astro` body has no `Quelle:`, no `model.categories` list, no `model.place`, no `model.times` / `wiederholung`.
- Built Liste / Karte / related-card HTML: card articles contain the title link, optional description, and marker-link hostname; they do not contain `Quelle:`. Detail heroes still match `/<p>Quelle: <a class="marker-link"/`.
- CSS: stretched title `::after` covers the article; `.entry-card .marker-link` is stacked above it.
- Touch-target test no longer requires `.entry-card li > a`.
- `zeit.test.ts`: same-day earlier start precedes later start when slug order would reverse them; existing “sorts by occurrence start then slug” stays.
- `DESIGN.md` Cards: body is title + optional description + hostname marker-link (no Quelle prefix); body stack gap `0.25rem`; card grid gap between media and body stays `0.75rem`; whole card is the detail hit target except the hostname.

## 8. Out of scope files

Do not edit agenda row markup in `AgendaSeite.astro` for this spec. Do not change detail `Quelle:` lines in `[slug].astro` pages. Do not change Abo mail “Quelle:” helpers.
