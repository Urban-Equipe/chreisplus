# chreisplus — Agenda-Uhr: Request-Zeit statt Build

Date: 2026-09-14  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) §2.7, *Ansichten & Filter* (Agenda, Filter Zeit), *Zeit & zeitlicher Zustand*  
Amends:

- `docs/superpowers/specs/2026-09-01-block2.7-agendaansicht-design.md` §1 (daily-build correctness for «heute»), §3.4–3.5, §3.7 (hit rule as implemented), §3.11 (page Stand vs window clock), §3.14, §4.2, §9 (Stand/`buildInstant` assertions that freeze the window)
- `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md` §2 (data-at-request-time clock), §3.4 (`buildInstant` on demand), §3.7 (availability floor) **for agenda URLs and list/map URLs with `zeit` only**

Where this spec and 2.7 / prerender-on-demand disagree on the **display clock**, the **prerender set**, or the **past-cut**, this spec wins. Filter grammar, RRULE expansion, overlap math, JSON-LD shape, chips, and 2.2/2.3 contracts stay as in 2.7.

Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not import `instance-zuerich` from `core/web`. Do not change Caddy routing. Do not implement hosting cron.

---

## 1. Goal

Agenda (always) and list/map **when `zeit` is set** answer «was läuft demnächst?» against **the current instant in `Europe/Zurich`**, not against the last site build or pipeline run.

1. Calendar facets (`heute` / `wochenende` / `woche` / agenda 7-day default) use the **calendar day of `now`**, with the same tables as 2.7 §3.5.
2. Occurrences that have already finished are omitted from the default list.
3. On agenda only, a no-JS `<details>` can reveal those finished occurrences **inside the same calendar window** (never before that window’s start).
4. Time-dependent HTML is computed at request time (Node SSR). It is not a frozen file from `filter-prerender`.

Success is the acceptance tests in §9, run offline. CI proof instance remains `core/beispiel-stadt`.

**Daily build** remains required for **data** freshness (snapshot, Stand, Abo batch). It is no longer what makes «heute» mean today.

## 2. Non-goals

- Free date range (`Datumsbereich`)
- Showing past events on list or map
- A shareable URL / path segment / query for «show past»
- Client-side filtering (`client:` islands)
- Changing Caddy `try_files` (missing files already reach Node)
- Live pipeline reads at request time (still the deploy JSON snapshot)
- Driving Abo mail windows from request `now` (batch keeps `buildInstant`)
- Page Stand on list/map
- GZ→RRULE, ICS series, schema split of `wiederholung`

## 3. Decisions

### 3.1 Two clocks

| Clock | Owns | Must not own |
|-------|------|----------------|
| **`now`** | Calendar windows, remaining window, past-cut, agenda row split | Visible page Stand, `build-meta.json`, Abo batch |
| **`buildInstant`** | Agenda page Stand (`Stand: DD.MM.YYYY, HH:MM`), `state/build-meta.json`, Abo deploy identity | Facet windows after this spec |

`resolveNow()` returns `new Date()`, or the parsed instant from optional `CHREISPLUS_NOW` (ISO-8601) for tests and harnesses. It **must not** read `CHREISPLUS_BUILD_TIME` or `state/build-meta.json`. Production deploys do **not** set `CHREISPLUS_NOW`. Missing `build-meta.json` must not throw from `resolveNow()`.

`windowFor` takes `now` (not `buildInstant`). Tests freeze `now` independently of `buildInstant` so one assertion can prove windows follow `now` while Stand still formats `buildInstant`.

### 3.2 Calendar window (unchanged tables, new clock)

Same half-open `[start, end)` intervals as 2.7 §3.5, keyed off Zurich parts of **`now`**:

| `zeit` | Calendar window |
|--------|-----------------|
| `heute` | local midnight of `now`’s calendar day → next calendar day 00:00 |
| `wochenende` | Mo–Fr: upcoming Saturday 00:00 → Monday 00:00. Sa–So: that weekend’s Saturday 00:00 → Monday 00:00 |
| `woche` | ISO week of `now`: Monday 00:00 → following Monday 00:00 |
| `null` on agenda | local midnight of `now`’s calendar day → +7 days |
| `null` on list/map | no time window |

`heute` remains **this calendar day**, not «24h from now». The 7-day default still ends at midnight +7, not at `now` +7×24h.

### 3.3 Remaining window and past-cut

From the calendar window `cal` and `now`:

```
remaining.start = max(cal.start, now)
remaining.end   = cal.end
```

If `remaining.start >= remaining.end`, the remaining set is empty (valid URL, not 404).

**Occurrence finished** (`isPastOccurrence(occ, now)`):

- If `ende` is set: `ende <= now` (existing `[start, ende)` semantics: an occurrence that ends at `now` is past).
- If `ende` is missing: `start < now`.

A running event (e.g. 14:00–17:00, request 15:00) is **not** past.

**`applyFilter`:** keep an Aktivität if it has ≥ 1 occurrence overlapping the window implied by `cutPast`:

| Caller | `cutPast` | Window |
|--------|-----------|--------|
| List/map with `zeit !== null` | `true` (default) | `remaining` |
| Agenda page | `false` | `cal` (so morning-only entities still reach the past `<details>`) |
| Sitemap / build-time hit counts | `false` | `cal` |

List/map still return each entity at most once. Agenda expands calendar hits to occurrence rows, then **partitions** remaining vs past (see §3.5). Do not keep a second `buildInstant` field on `ApplyFilterOptions`.

Sitemap uses `cutPast: false` so an evening deploy does not drop `/zeit/heute/` only because the morning is over.

### 3.4 Delivery: time-dependent URLs are SSR-only

No new Caddy rule. Existing `try_files` → Node already covers missing files.

**Always SSR** (no file under `dist/`, `prerender = false`):

- `/de/agenda/` (`index.astro` must not prerender)
- every `/de/agenda/…` catch-all
- `/de/liste/…` and `/de/karte/…` **when `state.zeit !== null`**

**Still prerendered files:** list/map hubs and filters with `zeit === null`, details, exports, diagnosis, other static pages.

`filter-prerender` / `enumerateHitPaths` must **not** snapshot agenda paths and must **not** snapshot list/map paths whose serialized state has a `zeit` segment. `staticAgendaFilterPaths` is unused for emit (may return `[]` or be dropped from the integration). Type page 1 **without** `zeit` on list/map stays on the availability floor.

**Availability (Node down):** agenda and `zeit/` list/map return 502/503. Hubs without time, type page 1 without `zeit`, details, and exports stay up. This **narrows** prerender-on-demand §3.7: «hit filters stay up» no longer includes time-dependent URLs.

### 3.5 Agenda UI: past inside the calendar window

Agenda only. List/map never show the control.

The same SSR page `applyFilter`s with `cutPast: false`, expands those entities to occurrence rows against `cal`, then partitions:

| Set | Occurrences |
|-----|-------------|
| Remaining (main list) | Overlap `remaining`; sort/day-group as 2.7 |
| Past in window | Overlap `cal` **and** `isPastOccurrence`; **not** in remaining (running events stay in remaining only) |

Past never starts before `cal.start`: `heute` only since that day’s 00:00; `woche` only since that Monday 00:00; 7-day default only since today’s 00:00 (not last week).

**Control:** `<details>` immediately above the remaining day groups (after Stand), closed by default. `<summary>` is the visible control; no JavaScript; no extra URL. Visible summary text: **`Vergangene anzeigen (`** + past **row** count + **`)`**. Inside: the same row markup and day headings as the main list.

Omit the entire `<details>` when the past set is empty (e.g. Tuesday + `wochenende`, or `heute` before the first finished occurrence).

**Empty remaining, past non-empty** (e.g. 22:00, all of today’s events finished): not 404; render `<details>` then **Keine Einträge.** for the main list. JSON-LD `itemListElement` still lists remaining entities only (omit the key when remaining is empty). `noindex` only when **both** sets are empty. `AboPanel` `empty` follows the remaining list (unchanged Block 4 meaning: no upcoming hits for this filter).

Page Stand stays `formatAgendaPageStand(buildInstant)` as in 2.7 §3.11.

### 3.6 Data snapshot

On-demand routes still read the **deployed instance JSON**, never a live pipeline run. Only the **clock** for windows changes.

## 4. Architecture

```
loadEntities() + configs     # cached snapshot, unchanged
        │
        ├─ parse path → FilterState | null
        ├─ now = resolveNow()
        ├─ cal = windowFor({ zeit, mount, now })
        ├─ remaining = remainingWindow(cal, now)
        ├─ applyFilter(..., { mount, now, cutPast })  # true on list/map+zeit; false on agenda
        ├─ list/map: sort / pins on remaining entities
        └─ agenda: expand against cal → partition remaining vs past → HTML
```

Indicative files (names may follow existing `lib/zeit/` patterns):

| Unit | Change |
|------|--------|
| `lib/zeit/windows.ts` | `windowFor({ zeit, mount, now })`; add `remainingWindow` |
| `lib/zeit/now.ts` (or equivalent) | `resolveNow()` |
| `lib/zeit/overlap.ts` or new helper | `isPastOccurrence` |
| `lib/zeit/rows.ts` | Optional splitter, or AgendaSeite partitions `agendaRows` against `cal` |
| `lib/filter/apply.ts` | `now` + `cutPast` |
| `lib/filter/enumerate.ts` | Prerender: skip `zeit !== null`; skip mount `agenda` |
| `integrations/filter-prerender.ts` | Stop listing agenda and zeit paths |
| `pages/de/agenda/index.astro` | `export const prerender = false` |
| `components/AgendaSeite.astro` | Dual row sets + `<details>`; Stand still `buildInstant` |
| `lib/agenda/sitemap.ts` / list+map sitemap | Hit tests with `cutPast: false` |

Public URL grammar is unchanged (2.7 §3.8). No `vergangen` segment.

## 5. Error handling

| Event | Result |
|-------|--------|
| Invalid path / unknown `zeit` / `seite` on agenda\|karte | 404 |
| Remaining empty, past empty | **Keine Einträge.**, no `<details>`, `noindex` |
| Remaining empty, past non-empty | **Keine Einträge.** + `<details>`, indexable |
| Naive `start` / display-only `wiederholung` | no occurrences (2.7) |
| Unparseable RRULE with valid prefix | no occurrences; request continues |
| Node down on SSR-only URL | 502/503 from Caddy |
| `CHREISPLUS_NOW` invalid | throw in tests/harness (fail fast); production unset |

## 6. Accessibility

`<details>`/`<summary>` is the disclosure: keyboard-operable, visible text, works with JavaScript disabled. Day headings and `<time datetime>` unchanged. No third-party hosts. No fake `<button>` that requires JS.

## 7. Components / interfaces

```ts
type TimeWindow = { start: Date; end: Date };

function windowFor(args: {
  zeit: ZeitFacette | null;
  mount: BrowseMount;
  now: Date;
}): TimeWindow | null;

function remainingWindow(cal: TimeWindow, now: Date): TimeWindow | null;
// null when max(cal.start, now) >= cal.end

function isPastOccurrence(
  occ: { start: Date; ende: Date | null },
  now: Date,
): boolean;

type ApplyFilterOptions = {
  mount: BrowseMount;
  now: Date;
  cutPast?: boolean; // default true
};
```

`occurrences(entity, window)` stays as in 2.7; callers pass `remaining` or `cal` as the window.

## 8. Out of scope reminders

Datumsbereich; past UI on list/map; query-string canonical URLs; changing 2.2/2.3; importing `instance-zuerich`; Block 3 capture; Abo batch clock; implementing Infomaniak cron; Caddy special-case always-proxy.

## 9. Testing

No network. Freeze `now` via `CHREISPLUS_NOW` and/or injected `Date` arguments. Freeze `buildInstant` separately when asserting Stand.

**Unit (Vitest)**

- `windowFor`: existing heute / wochenende / woche / 7-day cases, argument renamed to `now`
- `remainingWindow`: 15:00 on a `heute` calendar day → start is 15:00, end still next midnight; Tuesday + `wochenende` → remaining equals calendar (now before Saturday)
- `isPastOccurrence`: running 14:00–17:00 at 15:00 → false; `ende === now` → true; point start before `now` → true; point at `now` → false
- `applyFilter` `cutPast: true` (list/map+`zeit`): morning-only Aktivität absent from `heute` at 15:00; `cutPast: false` (agenda/sitemap): same entity present
- Agenda partition: remaining vs past rows; running event only in remaining
- `resolveNow`: `CHREISPLUS_NOW` parsed; ignores `build-meta.json` and `CHREISPLUS_BUILD_TIME`

**SSR / build**

1. After `astro build`, **no** files `dist/**/de/agenda/**` and **no** list/map files whose path contains `/zeit/`
2. Node handler for `/de/agenda/` and `/de/agenda/zeit/heute/` returns 200; frozen `now` = 15:00 with a 09:00–10:00 fixture → that row is inside `<details>`, not in the main list; 14:00–17:00 fixture is in the main list only
3. No `<details>` when past count is 0
4. Remaining empty + past non-empty → visible **Keine Einträge.** and a `<details>`
5. Page Stand `<time datetime>` equals frozen `buildInstant`, **not** `now`, when the two differ
6. Sitemap still includes `/de/agenda/` and a simple `/zeit/heute/` loc when the **calendar** window has hits at build, even if `cutPast` would empty remaining
7. Existing Abo/A11y checks that currently `readDist("de/agenda/…")` must hit the **Node handler** (or equivalent SSR), not a snapshot file
8. Toggle links among liste/karte/agenda still preserve `zeit` (unchanged)

**CI (`CHREISPLUS_BEISPIEL_BUILD`)**

`astro build` succeeds; do not treat missing `de/agenda/index.html` on disk as failure. Agenda routes are proved via the Node handler.

## 10. Follow-ups (do not build here)

1. Optional page Stand / equivalent on list/map when `zeit` is set (still 2.7 §10.8)
2. Daily cron remains data-ops, not agenda-clock (reprioritise vs 2.7 §10.5: clock correctness no longer depends on it)
3. Node-down fallback HTML for agenda (would be stale; not this slice)
4. Datumsbereich; series «next n»; GZ→RRULE (2.7 §10)

---

## Spec self-review notes (authors)

- No TBD on clocks, remaining vs calendar, past-cut predicate, SSR set, or `<details>` copy.
- `CHREISPLUS_BUILD_TIME` no longer freezes agenda windows; tests that still set it for Stand must add `CHREISPLUS_NOW` for windows.
- Availability floor exception is explicit and limited to time-dependent URLs.
- Past UI cannot leak events from before the facet window (7-day default ≠ «show last week»).
- Agenda `applyFilter` is `cutPast: false`; the past-cut is a row partition. List/map+`zeit` still drop finished-only entities. JSON-LD and Abo `empty` stay remaining-only; `noindex` only when both row sets empty.
