# chreisplus — Kreis-Startseite

Date: 2026-09-24  
Status: approved  
Depends on: [Kreis-Filter](./2026-09-24-kreis-filter-design.md), [Agenda request clock](./2026-09-14-agenda-request-clock-design.md), [Header default views](./2026-09-10-header-default-views-design.md).

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. The page is usable **without JavaScript**. Kreis matching stays the filter’s Quartier expansion. It does not read stored `entity.kreis`.

This is the landing the Kreis-Filter spec left open. It does not change the Ort menu.

---

## 1. Goal

Each Kreis has one public page, `/de/kreis/{n}/`, that shows what is on in that Kreis now and a short sample of its Treffpunkte. **Alle anzeigen** opens the existing Agenda and Karte with that Kreis already in the path.

Success is the acceptance tests in §11, run offline in CI.

## 2. Non-goals

- Highlighted content (a later spec fills the slot this page leaves empty)
- Any new link that opens this landing (header, footer, Ort menu, or elsewhere). On the landing itself, the existing header links still carry the Kreis out to Agenda, Karte, and Liste
- A map, filter bar, Ansicht switch, week rail, “Vergangene anzeigen”, or Abo panel on this page
- Matching stored `entity.kreis`
- Kreis ICS
- Ressourcen on this page
- Changing Liste, Karte, or Agenda behavior

## 3. Decisions

| Topic | Choice |
|---|---|
| URL | `/de/kreis/{n}/`, trailing slash, SSR (`prerender = false`) |
| Clock for Aktivitäten | Visit time, `resolveNow()`, same as Agenda |
| Treffpunkt sample | Stable for one publish (`resolveBuildInstant()`) |
| Activity floor | All of today that has not ended; if that is under 9 cards, fill from the next days up to 9, inside the Agenda’s 7-day window |
| Treffpunkte | Up to 6, hash-ranked |
| **Alle anzeigen** | Always, both sections |
| Empty copy | **Keine Einträge.** only when that section’s list is empty |
| Index | `noindex` only when the Kreis has no Treffpunkt and no Aktivität at all |
| Highlight | `KreisHighlight` renders nothing |

---

## 4. Route

`core/web/src/pages/de/kreis/[knr].astro`.

`{n}` is accepted when the whole segment is digits, it has no leading zero (the number `0` is allowed when it is in the set), and `Number(segment)` is in `kreisNumbers(quartiere)`. Otherwise the same empty 404 as an unknown filter path: `new Response(null, { status: 404, statusText: "Not Found" })`.

Examples: `/de/kreis/4/` is 200 when 4 is a known Kreis. `/de/kreis/04/` and an unknown number are 404. A known Kreis with no entries is still 200.

The response sets `Cache-Control: private, no-store`. The route is not emitted by `filter-prerender`. When Node is down, this URL is unavailable, same as Agenda.

Helper: `kreisLandingPath(knr, base)` → `{base}de/kreis/{knr}/`.

---

## 5. Page

Shell matches Agenda: `page-shell page-shell--wide`, `Header`, `SiteFuss`, `DetailHead`, `liste.css` (cards and the Stand line), `theme.css`.

Header receives this filter state and no separate `activeType`:

```ts
{
  typ: null,
  kategorien: [],
  quartier: null,
  kreis: n,
  zeit: null,
  page: 1,
}
```

`forPortalType` keeps `kreis`, so **Alle Aktivitäten** opens the Agenda for that Kreis, **Alle Treffpunkte** opens the Karte, and **Alle Ressourcen** opens the Liste. Category links keep the Kreis the same way. No type group is marked current.

Visible `h1`: `Kreis {n}` (no padding: `Kreis 4`). Document title is the same string. Meta description: `Aktivitäten und Treffpunkte im Kreis {n}.`

Under the `h1`, the Agenda Stand line: `formatAgendaPageStand(resolveBuildInstant())`.

Then, in order:

1. `KreisHighlight` with prop `kreis` (number). This slice’s component returns nothing: no element, no heading.
2. Aktivitäten section.
3. Treffpunkte section.

No filter bar, Ansicht switch, week rail, past disclosure, or Abo panel.

### 5.1 Aktivitäten

`h2`: `Das läuft heute im Kreis {n}`.

Cards are the Agenda `EntryCard` (`cardModel` + `timeOverlayForOccurrence`, card heading `h3`). The `filter` passed into `cardModel` is `{ typ: "aktivitaet", kreis: n, kategorien: [], quartier: null, zeit: null, page: 1 }`.

Today’s cards sit directly under the `h2`. Each later day is an `h3` containing `<time datetime="{dayKey}">` with the Agenda long date (`de-CH`, `Europe/Zurich`, weekday long, day 2-digit, month long, year numeric), then that day’s cards. Days stay in Agenda order.

When the shown list is empty, the section contains `<p>Keine Einträge.</p>` and no day heading.

**Alle anzeigen** is an `<a class="kreis-more">` after the list or the empty line. `href` is `agendaFilterPath` of the Aktivität state above (`/de/agenda/aktivitaet/kreis/4/`). The link is always rendered.

`.kreis-more` is the primary button: ink fill, paper text, square corners, min-height `2.75rem`, padding `0.55rem 1rem`, Roboto Black `0.875rem`. Focus is a 3px outline with 2px offset. No radius, no shadow.

### 5.2 Treffpunkte

`h2`: `Warst du schon mal hier?`

Up to six `EntryCard`s, no time overlay, card heading `h3`. `cardModel` receives `{ typ: "treffpunkt", kreis: n, kategorien: [], quartier: null, zeit: null, page: 1 }`.

Empty list: `<p>Keine Einträge.</p>`.

**Alle anzeigen** uses the same `.kreis-more` link. `href` is `karteFilterPath` of that Treffpunkt state (`/de/karte/treffpunkt/kreis/4/`). Always rendered.

---

## 6. Aktivitäten selection

`lib/kreis/landing.ts` exports `kreisLanding(...)`.

Inputs: entities, `byId`, quartiere, `knr`, `now` (visit), `buildInstant` (publish).

Activity rows use the same pipeline as `AgendaSeite` for this filter state:

- `applyFilter` with `mount: "agenda"`, `cutPast: false`, `now`, and `quartiere`
- `windowFor({ zeit: null, mount: "agenda", now })` (Zurich midnight of the visit day, plus 7 days)
- `partitionAgendaRows` → `.remaining` only

That drops an occurrence whose end is at or before `now`. An occurrence with no end is dropped once its start is before `now`. An occurrence that started yesterday and is still running stays, and `clipDay` places it on today. An occurrence that starts later today stays. The 7-day window is the same one the Agenda uses. **Alle anzeigen** shows the rest of that window, including days this page stopped after once it had nine cards, and the Agenda’s past disclosure. Occurrences beyond those seven days are on neither page.

`todayKey` is the Zurich calendar day of `now`, the same key `agendaRows` uses.

```ts
const todayCount = rows.filter((row) => row.dayKey === todayKey).length;
const take = Math.max(todayCount, Math.min(9, rows.length));
const shown = rows.slice(0, take);
```

`rows` is chronological, and today’s keys form a prefix, so:

| Remaining today | Remaining in the 7-day window | Shown |
|---|---|---|
| 12 | 20 | 12, all from today |
| 3 | 20 | 9: the 3 from today, then the next 6 |
| 3 | 4 | 4 |
| 0 | 9 | 9, from the next days |
| 0 | 0 | empty |

Nine is a floor, not a cap. Passed occurrences are not used to fill the floor. Each occurrence is its own card.

---

## 7. Treffpunkte selection

Candidates are `applyFilter` with the Treffpunkt state from §5.2, `mount: "liste"`, `now`, and `quartiere`. Zeit is skipped for Treffpunkte on that mount.

Rank:

```ts
function treffpunktSampleRank(buildInstant: Date, knr: number, slug: string): number {
  const text = `${buildInstant.toISOString()}\n${knr}\n${slug}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
```

Sort by `treffpunktSampleRank` ascending, then `slug` ascending. Take the first 6. Fewer than 6 candidates returns all of them, in that order. The visit time does not change the sample. The next publish can.

---

## 8. Index, sitemap, JSON-LD

**Membership** ignores the visit clock and the 7-day window. An entity is in the Kreis when `entitaet` is `treffpunkt` or `aktivitaet` and `slugifyQuartier(effectiveQuartier(entity, byId))` is one of the Quartier slugs with `kreis === n`. Null Quartier is out. Ressourcen do not count.

`noindex` when both counts are 0. A Kreis that still has Treffpunkte after today’s events have ended stays indexable. A Kreis whose only Aktivität is already over, and which has no Treffpunkt, also stays indexable.

Sitemap: `kreisLandingLocs(...)` adds `/de/kreis/{n}/` for every `n` in `kreisNumbers` whose membership count is greater than 0. Order is numeric. `buildSeoFiles` spreads these locs after `agendaLocs`. Kreise with no Treffpunkt and no Aktivität are omitted.

JSON-LD, only when at least one card is shown:

`mainEntity.itemListElement` has one `ListItem` per shown card, activities first, then the Treffpunkt sample. `position` starts at 1. Each `item.@id` is that entity’s detail canonical. Two occurrences of one Aktivität produce two list items. `numberOfItems` is the card count.

```json
{
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  "@id": "https://example.test/de/kreis/4/",
  "url": "https://example.test/de/kreis/4/",
  "name": "Kreis 4",
  "mainEntity": {
    "@type": "ItemList",
    "numberOfItems": 1,
    "itemListElement": [
      {
        "@type": "ListItem",
        "position": 1,
        "item": { "@id": "https://example.test/de/aktivitaet/beispiel/" }
      }
    ]
  }
}
```

`DetailHead`’s `jsonLd` becomes optional. When the prop is omitted, the page emits no JSON-LD script. Existing callers still pass it.

---

## 9. Files

| File | Role |
|---|---|
| `core/web/src/lib/kreis/landing.ts` | `kreisLanding`, `treffpunktSampleRank`, `kreisLandingPath`, `kreisLandingLocs` |
| `core/web/src/pages/de/kreis/[knr].astro` | SSR route |
| `core/web/src/components/KreisHighlight.astro` | Empty slot, prop `kreis: number` |
| `core/web/src/components/DetailHead.astro` | `jsonLd` optional |
| `core/web/src/lib/detail/seo-files.ts` | Include `kreisLandingLocs` |
| `core/web/src/styles/kreis-landing.css` | `.kreis-more` only |

`KreisHighlight` is the insertion point for the later highlight spec. This slice does not put a heading or a box in its place.

---

## 10. Copy

| Place | Text |
|---|---|
| `h1`, `<title>` | `Kreis {n}` |
| Meta | `Aktivitäten und Treffpunkte im Kreis {n}.` |
| Aktivitäten `h2` | `Das läuft heute im Kreis {n}` |
| Later-day `h3` | Agenda long date |
| Treffpunkte `h2` | `Warst du schon mal hier?` |
| Both links | `Alle anzeigen` |
| Empty section | `Keine Einträge.` |
| Stand | Existing `Stand: DD.MM.YYYY, HH:MM` |

---

## 11. Acceptance

Unit tests in `core/web/test/kreis-landing.test.ts`. Freeze `now` and `buildInstant`. No site build.

Aktivitäten, `now = 2026-09-24T18:00:00+02:00` (Zurich evening):

- Ended earlier today (`ende` 17:00) is dropped. Still running (17:00–19:00) and starting later today (20:00–21:00) stay.
- An overnight occurrence that started yesterday and ends tonight stays, with `dayKey` today.
- Twelve remaining today → twelve cards, every `dayKey` today.
- Three remaining today and eight on Friday → nine cards: those three, then the next six in Agenda order.
- Three today and one Friday → four cards.
- Nothing left in the 7-day window → empty activity list.
- A Treffpunkt whose Quartier is in another Kreis is excluded. A Treffpunkt with `kreis` stored on the entity and a Quartier outside this Kreis is excluded.

Treffpunkte:

- At most six.
- Two calls with the same `buildInstant` return the same slugs in the same order.
- That order equals sorting by `treffpunktSampleRank` then slug.
- Two candidates return two. **Alle anzeigen** is a page concern and stays in the render test.
- A second `buildInstant` is allowed to change the order. The test uses eight slugs and two instants that the rank function orders differently.

Render test (`kreis-landing-ssr.test.ts`, existing SSR harness, one fixture build):

- `h1` is `Kreis 4` (or whichever `knr` the fixture has).
- The two `h2` texts are `Das läuft heute im Kreis {n}` and `Warst du schon mal hier?`.
- Both **Alle anzeigen** `href`s are the Agenda and Karte URLs for that Kreis.
- The highlight slot adds no heading of its own.
- `/de/kreis/04/` and an unknown number return 404.
- A Kreis with no Treffpunkt and no Aktivität is `noindex`. A Kreis with a Treffpunkt is not.

Sitemap unit test: `kreisLandingLocs` includes `/de/kreis/1/` when that Kreis has a member, and omits a `knr` with none.

---

## 12. Out of scope reminders

Do not design the highlight. Do not add a navigation link to this page. Do not match stored `entity.kreis`. Do not put a map, filter bar, or Abo panel here. Do not import `instance-zuerich` from `core/web` or `core/src/chreisplus`.
