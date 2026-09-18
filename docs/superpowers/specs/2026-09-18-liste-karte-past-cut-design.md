# chreisplus — Liste/Karte: vergangene Aktivitäten ausblenden

Date: 2026-09-18  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Ansichten & Filter*, *Zeit & zeitlicher Zustand*  
Amends:

- `docs/superpowers/specs/2026-08-29-block2.4-listenansicht-design.md` §2 / §3 — the unfiltered Aktivität list is no longer a complete unmarked directory of past events
- `docs/superpowers/specs/2026-09-14-agenda-request-clock-design.md` §2 (non-goal “Showing past events on list or map” still means **no past UI** on list/map; this spec **hides** finished Aktivitäten on those mounts even without `zeit`) and §3.4 / prerender set
- `docs/superpowers/specs/2026-09-01-prerender-on-demand-design.md` §3.7 availability floor **for Liste/Karte URLs that can contain Aktivitäten**
- `docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` — Karte cards and pins follow the same remaining set as Liste

Where this spec and 2.4 / request-clock / prerender-on-demand disagree on the **Liste/Karte past-cut** or the **prerender set** for Aktivität-capable browse URLs, this spec wins. Filter grammar, RRULE expansion, overlap math, Agenda **Vergangene anzeigen**, JSON-LD shape, chips, and 2.2/2.3 contracts stay as shipped.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Browse stays usable **without JavaScript**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not change Caddy routing.

---

## 1. Goal

Liste (`/de/liste/…`) and Karte (`/de/karte/…`, pins and cards) hide finished Aktivitäten against **the current instant** (`resolveNow()`, `Europe/Zurich`), not against the last site build.

1. No **Vergangene anzeigen**, no extra URL, no client-side hide.
2. Keep a timed Aktivität if it is running or has any future occurrence (including far-future one-offs and open-ended series).
3. Keep Aktivitäten with no parseable `start` (untimed, not past).
4. Treffpunkte and Ressourcen never drop for time.
5. Zeit chips stay the request-clock remaining calendar window from the agenda-clock spec.
6. Time-dependent HTML is SSR. Caddy must not serve a this-morning snapshot for those URLs.

Success is the acceptance tests in §8, run offline. CI proof instance remains `core/beispiel-stadt`.

Daily build remains required for **data** freshness (snapshot, Stand, Abo batch). It is no longer what keeps finished Aktivitäten off Liste and Karte.

---

## 2. Non-goals

- Agenda behaviour, including **Vergangene anzeigen**
- Detail pages and related cards (Treffpunkt mini-agenda already uses remaining occurrences)
- A shareable URL / path segment / query for «show past»
- Client-side filtering (`client:` islands)
- Changing Caddy `try_files`
- Live pipeline reads at request time (still the deploy JSON snapshot)
- Driving Abo **batch clock** from request `now` (batch still uses `through` / deploy identity)
- Page Stand on list/map
- Occurrences on or after Zurich midnight 1 January 2100 (open remaining window end)
- Free date range (`Datumsbereich`), GZ→RRULE, schema split of `wiederholung`

---

## 3. Decisions

| Topic | Choice |
|---|---|
| Mounts | Liste and Karte only |
| Hide | Drop the entity from `applyFilter` (one card, one pin). No disclosure |
| No Zeit chip | Timed Aktivität stays iff it has ≥ 1 occurrence overlapping `[now, 2100-01-01 Zurich 00:00)` |
| Untimed | `parseInstant(entity.start) === null` → keep |
| Running | `ende > now` overlaps the open window (existing `occurrences` duration slack) |
| Zeit chip | Unchanged: `remainingWindow(cal, now)` when `cutPast` |
| Other types | Treffpunkt / Ressource pass the time check when there is no calendar window |
| Clock | `resolveNow()` / injected `now`; not `buildInstant` |
| Past UI | None on Liste/Karte |
| Abo / JSON-LD / pins | Same `applyFilter` set as HTML (`cutPast` default true) |

### 3.1 Open remaining window

```ts
function openRemainingWindow(now: Date): TimeWindow {
  return { start: now, end: zurichMidnight(2100, 1, 1) };
}
```

Reuse `occurrences(entity, window)`. Do **not** change `windowFor({ zeit: null, mount: "liste" | "karte" })` — it stays `null` so Treffpunkte and Ressourcen are not treated as timed.

### 3.2 `applyFilter`

`cutPast` stays default `true`. Calendar window logic is unchanged:

| `cal` | `cutPast` | Time check |
|-------|-----------|------------|
| non-null | true | `window = remainingWindow(cal, clock)`; Aktivitäten only; need `occurrences` in `window` |
| non-null | false | `window = cal` (Agenda / sitemap `/zeit/`) |
| null | true | Treffpunkt / Ressource / untimed Aktivität keep; timed Aktivität needs `occurrences` in `openRemainingWindow(clock)` |
| null | false | no time check (enumerate still uses this only where it still prerenders) |

When `options` is omitted and `zeit === null`, `cal` is null and `cutPast` defaults true — category/quartier sitemap locs therefore follow the remaining set.

### 3.3 Request-clock URLs

A Liste or Karte `FilterState` **needs the request clock** when:

```ts
state.zeit !== null || state.typ === null || state.typ === "aktivitaet"
```

Helper name: `browseNeedsRequestClock(state)` (list/map only; Agenda is always SSR).

**Still prerendered files:** hubs; Treffpunkt and Ressource type lists/maps (category, quartier, paging); details; exports.

**Never snapshot** (SSR only):

- `/de/liste/aktivitaet/…` and `/de/karte/aktivitaet/…`
- mixed Liste/Karte (`typ === null`)
- all `/zeit/` Liste/Karte (already)

`staticFilterPathsWithHits`: continue skipping `zeit !== null`. Also skip `typ === null` and `typ === "aktivitaet"`. Availability-floor “always emit type page 1” emits **Treffpunkt and Ressource only**, not Aktivität.

Liste/Karte pages with `browseNeedsRequestClock(state)` send `Cache-Control: private, no-store`. Treffpunkt/Ressource pages without `zeit` do not.

If Node is down, those SSR URLs return 502/503. Treffpunkt/Ressource directories stay up. This **narrows** prerender-on-demand §3.7: «hit filters stay up» no longer includes Aktivität-capable Liste/Karte URLs.

### 3.4 Sitemap, paging, Abo

- `/de/liste/aktivitaet/` page 1 and `/de/karte/aktivitaet/` stay in the sitemap as type directories even when remaining is empty.
- Further Aktivität list pages and simple-facet locs use `applyFilter` with default `cutPast` (remaining at **build** `now`). Do not emit page-2 locs from the unfiltered all-Aktivitäten count.
- `selectAdditions` uses `cutPast` default **true** (drop the explicit `false`) so digest items match the visible remaining set at batch `through`. The batch clock itself does not change.

### 3.5 Empty and errors

| Event | Result |
|-------|--------|
| Remaining empty | Valid URL; **Keine Einträge.**; `noindex` |
| Karte remaining has no pins | **Keine Einträge mit Ort.** (existing) |
| Mixed filter still has Treffpunkte | Not empty |
| Page > last remaining page | 404 (existing) |
| Invalid filter grammar | 404 |
| Node down on SSR URL | 502/503 |
| Occurrence at/after 2100-01-01 Zurich | Treated as no remaining occurrence |

---

## 4. Architecture

```
resolveNow()
    │
    ├─ zeit set  → cal = windowFor → remainingWindow if cutPast
    └─ zeit null → cal = null
                    cutPast true → timed Aktivitäten vs openRemainingWindow(now)
        │
        ▼
applyFilter → Liste cards / Karte cards+pins / JSON-LD / Abo
```

| Unit | Change |
|------|--------|
| `lib/zeit/windows.ts` | `openRemainingWindow(now)` |
| `lib/filter/apply.ts` | null-`cal` + `cutPast` branch; `parseInstant` for untimed |
| `lib/filter/state.ts` or small helper | `browseNeedsRequestClock` |
| `lib/filter/enumerate.ts` | skip Aktivität and mixed; floor without `aktivitaet` |
| `ListeSeite.astro` / `KarteSeite.astro` | `Cache-Control` from `browseNeedsRequestClock` |
| `lib/liste/sitemap.ts` / `lib/karte/sitemap.ts` | type-directory + remaining paging |
| `lib/abo/additions.ts` | `cutPast` true |

Templates do not add a past disclosure. `EntryCard` markup does not change.

---

## 5. Accessibility

No new control. Finished rows are absent from the DOM, so they are absent from the keyboard and screen-reader order. Empty copy stays **Keine Einträge.** Existing `aria-live` viewport note on Karte is unchanged. JavaScript is not required.

---

## 6. Out of scope reminders

Agenda past `<details>`; detail related; show-past URL; client JS; Caddy; `instance-zuerich`; 2100+ occurrences; Datumsbereich.

---

## 7. Components / interfaces

```ts
function openRemainingWindow(now: Date): TimeWindow;

function browseNeedsRequestClock(state: FilterState): boolean;
// zeit !== null || typ === null || typ === "aktivitaet"
```

`ApplyFilterOptions` is unchanged (`cutPast?: boolean`, default true).

---

## 8. Testing

No network. Freeze `now` via `CHREISPLUS_NOW` and/or injected `Date` arguments.

**Unit (Vitest)**

- `openRemainingWindow`: start is `now`; end is Zurich midnight 2100-01-01
- `browseNeedsRequestClock`: true for mixed, Aktivität, any `zeit`; false for Treffpunkt/Ressource without `zeit`
- `applyFilter` without Zeit, `cutPast: true`, `now` = 2026-09-01 15:00 Zurich: morning one-off 09:00–10:00 gone; 14:00–17:00 kept; 2028-06-01 one-off kept; weekly series with a later occurrence kept; `UNTIL` last month gone; missing/naive `start` kept; Treffpunkt kept
- same fixtures, `cutPast: false`: morning one-off present
- Zeit `heute` at 15:00 unchanged (morning gone, running kept, Treffpunkt excluded by calendar window)
- `staticFilterPathsWithHits`: no `aktivitaet`, no mixed `typ` null, no `zeit/`; still emits `treffpunkt` and `ressource` type page 1 (zero-hit floor)
- `listLocs` / `karteLocs`: contain `/de/liste/aktivitaet/` and `/de/karte/aktivitaet/` even when remaining is empty; do not paginate from past-only extras
- `selectAdditions`: a finished one-off with `first_seen` in the batch window is **not** an addition

**SSR / build**

1. After `astro build`, **no** files `dist/**/de/liste/aktivitaet/**` or `dist/**/de/karte/aktivitaet/**`, and **no** mixed Liste/Karte snapshots (`typ` unset). Treffpunkt/Ressource list and map files remain.
2. Node handler for `/de/liste/aktivitaet/` with frozen `now` = 15:00 omits a 09:00–10:00 fixture and includes a 14:00–17:00 fixture. Same remaining rule on `/de/karte/aktivitaet/` (card + pin id).
3. `Cache-Control: private, no-store` on those SSR responses; Treffpunkt list/map without `zeit` do not require that header.
4. Existing tests that `readFileSync` / `existsSync` `de/liste/aktivitaet/index.html` or `de/karte/aktivitaet/index.html` (build-liste, build-karte, build-diagnosis, abo-panel, abo-panel-empty-build) must use the Node handler (or equivalent SSR), not a snapshot file.

**CI (`CHREISPLUS_BEISPIEL_BUILD`)**

`astro build` succeeds; do not treat missing `de/liste/aktivitaet/index.html` on disk as failure. Aktivität list/map routes are proved via the Node handler.

---

## 9. Follow-ups (do not build here)

1. Optional page Stand on list/map (still 2.7 §10.8 / request-clock follow-up)
2. Node-down fallback HTML for Aktivität browse (would be stale; not this slice)
3. Detail related / search Pagefind past-cut, if those surfaces still show finished one-offs

---

## Spec self-review notes (authors)

- No TBD on the open window end, untimed rule, SSR set, or sitemap type-directory.
- `windowFor` for Liste/Karte without Zeit stays `null`; past-cut is a separate `cutPast` branch.
- Availability floor exception is explicit and limited to Aktivität-capable list/map URLs.
- Abo clock stays batch `through`; only `cutPast` aligns with the remaining set.
