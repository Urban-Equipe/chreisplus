# Liste/Karte Past-Cut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hide finished Aktivitäten on Liste and Karte at request time, with no past disclosure and no extra URL.

**Architecture:** Extend `applyFilter`’s existing `cutPast` so that when there is no Zeit chip, timed Aktivitäten must overlap `openRemainingWindow(now)` (`[now, Zurich midnight 2100-01-01)`). Untimed Aktivitäten, Treffpunkte, and Ressourcen stay. Do not prerender Liste/Karte URLs that can contain Aktivitäten; those pages SSR like `/zeit/` today.

**Tech Stack:** TypeScript, Vitest (`core/web`), Astro SSR (`prerender = false` catch-alls + filter-prerender snapshots).

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-18-liste-karte-past-cut-design.md`.
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Browse stays usable without JavaScript. No `client:` islands. No “show past” URL.
- Do not change Agenda **Vergangene anzeigen**, detail pages, related cards, or Caddy routing.
- `windowFor({ zeit: null, mount: "liste" | "karte" })` stays `null`.
- Do not stage `.superpowers/`, `graphify-out/`, test results, generated instance data, or unrelated files.
- Isolated worktree is created at execution time via `superpowers:using-git-worktrees`.

---

## File Map

### New files

- `core/web/test/liste-karte-past-cut-ssr.test.ts` — no snapshot files; Node handler remaining set + Cache-Control

### Modified files

- `core/web/src/lib/zeit/windows.ts` — `openRemainingWindow`
- `core/web/test/zeit.test.ts` — window tests
- `core/web/src/lib/filter/state.ts` — `browseNeedsRequestClock`
- `core/web/src/lib/filter/apply.ts` — null-`cal` + `cutPast` branch
- `core/web/test/filter.test.ts` — `applyFilter`, `browseNeedsRequestClock`, enumerate
- `core/web/src/lib/filter/enumerate.ts` — skip Aktivität/mixed; floor without `aktivitaet`
- `core/web/src/lib/liste/sitemap.ts` — Aktivität type directory + remaining paging
- `core/web/src/lib/karte/sitemap.ts` — always include `/de/karte/aktivitaet/`; pass `now`
- `core/web/test/liste.test.ts` — past-only extras do not emit page 2
- `core/web/test/karte.test.ts` — empty remaining still lists type URL
- `core/web/src/lib/abo/additions.ts` — drop `cutPast: false`
- `core/web/test/abo-additions.test.ts` — finished one-off is not an addition
- `core/web/src/components/ListeSeite.astro` — Cache-Control from `browseNeedsRequestClock`
- `core/web/src/components/KarteSeite.astro` — same
- `core/web/test/build-liste.test.ts` — Aktivität page via SSR
- `core/web/test/build-karte.test.ts` — Aktivität map via SSR
- `core/web/test/build-diagnosis.test.ts` — no dist files; SSR for Aktivität/mixed
- `core/web/test/build-beispiel.test.ts` — mixed category via SSR
- `core/web/test/abo-panel.test.ts` — Aktivität/mixed calendar checks via SSR
- `core/web/test/abo-panel-empty-build.test.ts` — empty Aktivität list via SSR
- `docs/superpowers/specs/2026-09-18-liste-karte-past-cut-design.md` — status `accepted` after wiring ships

---

### Task 1: `openRemainingWindow`

**Files:**
- Modify: `core/web/src/lib/zeit/windows.ts`
- Test: `core/web/test/zeit.test.ts`

**Interfaces:**
- Consumes: `zurichMidnight(year, month, day): Date`, `TimeWindow`
- Produces: `openRemainingWindow(now: Date): TimeWindow` with `start === now` and `end === zurichMidnight(2100, 1, 1)`

- [ ] **Step 1: Write the failing test**

In `core/web/test/zeit.test.ts`, add `openRemainingWindow` to the existing `windows` import:

```ts
import {
  openRemainingWindow,
  relatedAktivitaetenWindow,
  remainingWindow,
  type TimeWindow,
  windowFor,
} from "../src/lib/zeit/windows";
```

Immediately after the `describe("remainingWindow")` block, add:

```ts
describe("openRemainingWindow", () => {
  it("starts at now and ends at Zurich midnight 1 January 2100", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const w = openRemainingWindow(now);
    expect(iso(w.start)).toBe(now.toISOString());
    expect(iso(w.end)).toBe(
      new Date("2100-01-01T00:00:00+01:00").toISOString(),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run from `core/web`:

```bash
npx vitest run test/zeit.test.ts -t "openRemainingWindow" -v
```

Expected: FAIL with `openRemainingWindow` is not exported / is not a function.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/zeit/windows.ts`, after `remainingWindow`, add:

```ts
export function openRemainingWindow(now: Date): TimeWindow {
  return { start: now, end: zurichMidnight(2100, 1, 1) };
}
```

Do not change `windowFor`. Do not change `remainingWindow`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run test/zeit.test.ts -v
```

Expected: PASS, including `openRemainingWindow` and existing `windowFor` “returns null on list without zeit”.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/zeit/windows.ts core/web/test/zeit.test.ts
git commit -m "$(cat <<'EOF'
feat(web): define an open remaining window from now to 2100

Give Liste/Karte a far-future time box so later filter code can keep running and future Aktivitäten without a Zeit chip.
EOF
)"
```

---

### Task 2: `browseNeedsRequestClock`

**Files:**
- Modify: `core/web/src/lib/filter/state.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `FilterState`
- Produces: `browseNeedsRequestClock(state: FilterState): boolean` — `true` when `state.zeit !== null || state.typ === null || state.typ === "aktivitaet"`

- [ ] **Step 1: Write the failing tests**

In `core/web/test/filter.test.ts`, change the state import to a value import:

```ts
import {
  browseNeedsRequestClock,
  type FilterState,
} from "../src/lib/filter/state";
```

After the `parseFilterPath / serializeFilterPath` describe, add:

```ts
describe("browseNeedsRequestClock", () => {
  const base: FilterState = {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    zeit: null,
    page: 1,
  };

  it("is true for mixed, Aktivität, and any zeit chip", () => {
    expect(browseNeedsRequestClock({ ...base, typ: null })).toBe(true);
    expect(browseNeedsRequestClock({ ...base, typ: "aktivitaet" })).toBe(true);
    expect(browseNeedsRequestClock({ ...base, zeit: "heute" })).toBe(true);
  });

  it("is false for Treffpunkt and Ressource without zeit", () => {
    expect(browseNeedsRequestClock(base)).toBe(false);
    expect(browseNeedsRequestClock({ ...base, typ: "ressource" })).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/filter.test.ts -t "browseNeedsRequestClock" -v
```

Expected: FAIL with `browseNeedsRequestClock` is not exported / is not a function.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/filter/state.ts`, after the `FilterState` type, add:

```ts
export function browseNeedsRequestClock(state: FilterState): boolean {
  return (
    state.zeit !== null || state.typ === null || state.typ === "aktivitaet"
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run test/filter.test.ts -t "browseNeedsRequestClock" -v
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/filter/state.ts core/web/test/filter.test.ts
git commit -m "$(cat <<'EOF'
feat(web): mark Liste/Karte URLs that need the request clock

Identify mixed, Aktivität, and Zeit-filtered browse pages so later SSR and Cache-Control can skip frozen HTML for those routes.
EOF
)"
```

---

### Task 3: `applyFilter` open remaining cut

**Files:**
- Modify: `core/web/src/lib/filter/apply.ts`
- Modify: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `openRemainingWindow(now)`, `parseInstant(entity.start)`, `occurrences(entity, window)`, existing `cutPast` default `true`
- Produces: when `cal === null` and `cutPast`, timed Aktivitäten stay iff `occurrences(entity, openRemainingWindow(clock)).length > 0`; `parseInstant(start) === null` keeps the entity; Treffpunkt/Ressource unchanged

- [ ] **Step 1: Write the failing tests**

In `core/web/test/filter.test.ts`, inside `describe("applyFilter")`, after the existing `"cutPast drops a finished morning activity from heute at 15:00"` test, append:

```ts
  it("without zeit, cutPast drops finished timed Aktivitäten and keeps the rest", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const morning = entity({
      id: "ak_morning",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const running = entity({
      id: "ak_running",
      entitaet: "aktivitaet",
      start: "2026-09-01T14:00:00+02:00",
      ende: "2026-09-01T17:00:00+02:00",
    });
    const future = entity({
      id: "ak_future",
      entitaet: "aktivitaet",
      start: "2028-06-01T18:00:00+02:00",
    });
    const weekly = entity({
      id: "ak_weekly",
      entitaet: "aktivitaet",
      start: "2026-08-26T18:00:00+02:00",
      wiederholung: "FREQ=WEEKLY;BYDAY=WE",
    });
    const untilLastMonth = entity({
      id: "ak_until",
      entitaet: "aktivitaet",
      start: "2026-07-07T18:00:00+02:00",
      wiederholung: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20260801T000000Z",
    });
    const untimed = entity({
      id: "ak_untimed",
      entitaet: "aktivitaet",
    });
    const naive = entity({
      id: "ak_naive",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00",
    });
    const tooFar = entity({
      id: "ak_2100",
      entitaet: "aktivitaet",
      start: "2100-01-01T00:00:00+01:00",
    });
    const entities = [
      park,
      morning,
      running,
      future,
      weekly,
      untilLastMonth,
      untimed,
      naive,
      tooFar,
    ];
    const byIdLocal = indexById(entities);
    const state: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      zeit: null,
      page: 1,
    };
    expect(
      applyFilter(entities, state, byIdLocal, {
        mount: "liste",
        now,
        cutPast: true,
      }).map((e) => e.id),
    ).toEqual([
      "tp_park",
      "ak_running",
      "ak_future",
      "ak_weekly",
      "ak_untimed",
      "ak_naive",
    ]);
    expect(
      applyFilter(entities, state, byIdLocal, {
        mount: "liste",
        now,
        cutPast: false,
      }).map((e) => e.id),
    ).toEqual([
      "tp_park",
      "ak_morning",
      "ak_running",
      "ak_future",
      "ak_weekly",
      "ak_until",
      "ak_untimed",
      "ak_naive",
      "ak_2100",
    ]);
  });
```

Existing `applyFilter` tests that use Aktivitäten **without** `start` must keep passing (untimed).

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/filter.test.ts -t "without zeit, cutPast" -v
```

Expected: FAIL — morning one-off still in the `cutPast: true` result.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/filter/apply.ts`, add imports:

```ts
import { parseInstant } from "../zeit/parse-instant";
import {
  type BrowseMount,
  openRemainingWindow,
  remainingWindow,
  windowFor,
} from "../zeit/windows";
```

Remove the old `remainingWindow, windowFor` import line so there is only one `../zeit/windows` import.

Inside the `entities.filter` callback, immediately after the `if (window !== null) { ... }` block, add:

```ts
    if (cal === null && cutPast && entity.entitaet === "aktivitaet") {
      if (
        parseInstant(entity.start) !== null &&
        occurrences(entity, openRemainingWindow(clock)).length === 0
      ) {
        return false;
      }
    }
```

Do not change the calendar-window branch. Do not make `windowFor` return a window for Liste/Karte without Zeit.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run test/filter.test.ts test/zeit.test.ts -v
npx tsc --noEmit
```

Expected: PASS / `tsc` exit 0.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/filter/apply.ts core/web/test/filter.test.ts
git commit -m "$(cat <<'EOF'
feat(web): drop finished Aktivitäten from unfiltered browse

Apply the existing past-cut to Liste/Karte without a Zeit chip so one-shots that already ended leave the remaining set while untimed and future entries stay.
EOF
)"
```

---

### Task 4: Sitemap remaining paging

**Files:**
- Modify: `core/web/src/lib/liste/sitemap.ts`
- Modify: `core/web/src/lib/karte/sitemap.ts`
- Modify: `core/web/test/liste.test.ts`
- Modify: `core/web/test/karte.test.ts`

**Interfaces:**
- Consumes: `applyFilter(..., { mount, now })` with default `cutPast`
- Produces: `/de/liste/aktivitaet/` and `/de/karte/aktivitaet/` always present even when remaining is empty; further Aktivität list pages from remaining count only

- [ ] **Step 1: Write the failing tests**

In `core/web/test/liste.test.ts`, inside `describe("listLocs")`, add:

```ts
  it("keeps Aktivität page 1 when remaining is empty and does not paginate past-only extras", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const past = Array.from({ length: 21 }, (_, i) =>
      entity({
        id: `ak_${i}`,
        entitaet: "aktivitaet",
        slug: `past-${i}`,
        titel: { de: `Past ${i}` },
        start: "2026-08-01T18:00:00+02:00",
        ende: "2026-08-01T19:00:00+02:00",
      }),
    );
    const locs = listLocs(past, "/", null, [], [], now);
    expect(locs).toContain("/de/liste/aktivitaet/");
    expect(locs).not.toContain("/de/liste/aktivitaet/2/");
  });
```

`liste.test.ts` already has an `entity` helper. If `listLocs` is not imported, add:

```ts
import { listLocs } from "../src/lib/liste/sitemap";
```

In `core/web/test/karte.test.ts`, inside the `karteLocs` describe, add:

```ts
  it("keeps the Aktivität type URL when remaining is empty", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const past = ent({
      id: "ak_past",
      entitaet: "aktivitaet",
      start: "2026-08-01T18:00:00+02:00",
      ende: "2026-08-01T19:00:00+02:00",
    });
    const locs = karteLocs([past], "/", null, [], [], now);
    expect(locs).toContain("/de/karte/aktivitaet/");
  });
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx vitest run test/liste.test.ts test/karte.test.ts -t "remaining" -v
```

Expected: FAIL — list emits `/de/liste/aktivitaet/2/` from 21 past entities; karte type loop omits `/de/karte/aktivitaet/` when hits are empty.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/liste/sitemap.ts`, replace the `for (const type of LIST_TYPES)` loop with:

```ts
  for (const type of LIST_TYPES) {
    if (type === "aktivitaet") {
      const remaining = sortByTitelDe(
        applyFilter(
          entities,
          {
            typ: "aktivitaet",
            kategorien: [],
            quartier: null,
            zeit: null,
            page: 1,
          },
          byId,
          { mount: "liste", now },
        ),
      );
      locs.push(canonicalUrl(listPagePath("aktivitaet", 1, base), site));
      const { totalPages } = paginate(remaining, PAGE_SIZE, 1);
      for (let page = 2; page <= totalPages; page += 1) {
        locs.push(canonicalUrl(listPagePath("aktivitaet", page, base), site));
      }
      continue;
    }
    const ofType = sortByTitelDe(entities.filter((e) => e.entitaet === type));
    const { totalPages } = paginate(ofType, PAGE_SIZE, 1);
    for (let page = 1; page <= totalPages; page += 1) {
      locs.push(canonicalUrl(listPagePath(type, page, base), site));
    }
  }
```

In the category and quartier loops in the same file, change `applyFilter(entities, state, byId)` to:

```ts
      const hits = applyFilter(entities, state, byId, {
        mount: "liste",
        now,
      });
```

In `core/web/src/lib/karte/sitemap.ts`, replace the type loop with:

```ts
  for (const typ of LIST_TYPES) {
    const state: FilterState = {
      typ,
      kategorien: [],
      quartier: null,
      zeit: null,
      page: 1,
    };
    const hits = applyFilter(entities, state, byId, {
      mount: "karte",
      now,
    });
    if (typ === "aktivitaet" || hits.length > 0) {
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
    }
  }
```

In that file’s category and quartier loops, pass `{ mount: "karte", now }` into `applyFilter` the same way.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run test/liste.test.ts test/karte.test.ts test/filter.test.ts -v
```

Expected: PASS. Existing `listLocs` “empty page 1” still contains `/de/liste/aktivitaet/`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/liste/sitemap.ts core/web/src/lib/karte/sitemap.ts core/web/test/liste.test.ts core/web/test/karte.test.ts
git commit -m "$(cat <<'EOF'
feat(web): sitemap Aktivität browse from the remaining set

Keep the type-directory URLs even when nothing is left, and stop advertising extra list pages that only existed because past one-offs were counted.
EOF
)"
```

---

### Task 5: Abo digest matches remaining

**Files:**
- Modify: `core/web/src/lib/abo/additions.ts`
- Modify: `core/web/test/abo-additions.test.ts`

**Interfaces:**
- Consumes: `applyFilter` default `cutPast: true`
- Produces: `selectAdditions` no longer passes `cutPast: false`; a finished one-off with `first_seen` in the batch window is not an addition

- [ ] **Step 1: Write the failing test**

In `core/web/test/abo-additions.test.ts`, inside `describe("selectAdditions")`, add:

```ts
  it("omits a finished one-off even when first_seen is in the batch window", () => {
    const finished = entity({
      id: "ak_done",
      entitaet: "aktivitaet",
      slug: "done",
      titel: { de: "Done" },
      start: "2026-09-10T09:00:00+02:00",
      ende: "2026-09-10T10:00:00+02:00",
      first_seen: "2026-09-15T12:00:00+02:00",
    });
    const result = selectAdditions(buildInput([finished]));
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
  });
```

Existing tests that use Aktivitäten **without** `start` must keep passing.

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/abo-additions.test.ts -t "omits a finished one-off" -v
```

Expected: FAIL — `result.total` is 1 because `cutPast: false`.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/abo/additions.ts`, change `selectAdditions` to:

```ts
  const filtered = applyFilter(input.entities, input.state, input.byId, {
    mount: "liste",
    now: input.through,
  });
```

Do not change `after` / `through`. Do not read `resolveNow()`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx vitest run test/abo-additions.test.ts -v
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/abo/additions.ts core/web/test/abo-additions.test.ts
git commit -m "$(cat <<'EOF'
feat(web): keep Abo additions on the remaining Aktivität set

Stop digesting finished one-offs that the public Liste would already hide at the batch clock.
EOF
)"
```

---

### Task 6: SSR Aktivität/mixed browse

**Files:**
- Modify: `core/web/src/lib/filter/enumerate.ts`
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Modify: `core/web/test/filter.test.ts`
- Create: `core/web/test/liste-karte-past-cut-ssr.test.ts`
- Modify: `core/web/test/build-liste.test.ts`
- Modify: `core/web/test/build-karte.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/build-beispiel.test.ts`
- Modify: `core/web/test/abo-panel.test.ts`
- Modify: `core/web/test/abo-panel-empty-build.test.ts`
- Modify: `docs/superpowers/specs/2026-09-18-liste-karte-past-cut-design.md` (status line only)

**Interfaces:**
- Consumes: `browseNeedsRequestClock(state)`
- Produces: `staticFilterPathsWithHits` skips `browseNeedsRequestClock` states; availability floor emits Treffpunkt and Ressource only; Liste/Karte send `Cache-Control: private, no-store` when `browseNeedsRequestClock`; no dist HTML under `de/liste/aktivitaet/`, `de/karte/aktivitaet/`, or mixed (`typ` unset) filter paths

- [ ] **Step 1: Write the failing unit tests**

In `core/web/test/filter.test.ts`, in `"always prerenders type-only page 1 even with zero hits on the mount"`, replace:

```ts
      expect(pfads).toContain("aktivitaet");
```

with:

```ts
      expect(pfads).not.toContain("aktivitaet");
      expect(pfads.every((pfad) => !pfad.startsWith("aktivitaet"))).toBe(true);
```

In `"skips zero-hit states but keeps hit states and pagination"`, after the existing expects, add:

```ts
    expect(pfads).not.toContain("kategorie/meet");
    expect(pfads).not.toContain("aktivitaet");
    expect(pfads.some((pfad) => pfad.startsWith("kategorie/"))).toBe(false);
```

In `core/web/test/filter.test.ts` describe `"zero-hit noindex"`, add:

```ts
  it("sends no-store from browseNeedsRequestClock on Liste and Karte", () => {
    for (const component of ["ListeSeite", "KarteSeite"]) {
      const src = readFileSync(
        join(webRoot, `src/components/${component}.astro`),
        "utf8",
      );
      expect(src).toContain("browseNeedsRequestClock");
      expect(src).toContain('Cache-Control", "private, no-store"');
    }
  });
```

- [ ] **Step 2: Run unit tests to verify they fail**

```bash
npx vitest run test/filter.test.ts -t "prerenders type-only|skips zero-hit|browseNeedsRequestClock on Liste" -v
```

Expected: FAIL — paths still include `aktivitaet` and mixed `kategorie/meet`; templates still key Cache-Control off `state.zeit !== null`.

- [ ] **Step 3: Implement enumerate + Cache-Control**

In `core/web/src/lib/filter/enumerate.ts`, import:

```ts
import { browseNeedsRequestClock, type FilterState } from "./state";
```

Keep the existing `FilterState` type import only if it is not duplicated.

In `staticFilterPathsWithHits`, replace `if (state.zeit !== null) continue;` with:

```ts
    if (browseNeedsRequestClock(state)) continue;
```

Replace the availability-floor loop with:

```ts
  for (const typ of LIST_TYPES) {
    if (typ === "aktivitaet") continue;
    const pfad = serializeFilterPath({
      typ,
      kategorien: [],
      quartier: null,
      zeit: null,
      page: 1,
    }).join("/");
    if (!seen.has(pfad)) {
      paths.push({ params: { pfad } });
      seen.add(pfad);
    }
  }
```

In `core/web/src/components/ListeSeite.astro`, add:

```ts
import { browseNeedsRequestClock, type FilterState } from "../lib/filter/state";
```

Remove the old `import type { FilterState }` line. Replace:

```ts
if (state.zeit !== null) {
  Astro.response.headers.set("Cache-Control", "private, no-store");
}
```

with:

```ts
if (browseNeedsRequestClock(state)) {
  Astro.response.headers.set("Cache-Control", "private, no-store");
}
```

In `core/web/src/components/KarteSeite.astro`, the same import and `if` replacement.

- [ ] **Step 4: Run unit tests**

```bash
npx vitest run test/filter.test.ts -v
```

Expected: PASS.

- [ ] **Step 5: Write the failing SSR / build tests**

Create `core/web/test/liste-karte-past-cut-ssr.test.ts`:

```ts
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mapFeatures,
  mini,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function listHtml(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) {
    return acc;
  }
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      listHtml(path, acc);
    } else if (name === "index.html") {
      acc.push(path);
    }
  }
  return acc;
}

function writeJson(path: string, value: Record<string, unknown>): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writePastCutFixture(): string {
  const dir = join(tmpdir(), `chreisplus-past-cut-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  cpSync(mini, dir, { recursive: true });
  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_morning.json"), {
    external_id: "src-a:morning",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_morning",
    kategorien: ["meet"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    slug: "morning",
    source: "src-a",
    start: "2026-09-01T09:00:00+02:00",
    ende: "2026-09-01T10:00:00+02:00",
    titel: { de: "Morgenslot" },
    lat: 47.38,
    lon: 8.54,
  });
  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_running.json"), {
    external_id: "src-a:running",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_running",
    kategorien: ["meet"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    slug: "running",
    source: "src-a",
    start: "2026-09-01T14:00:00+02:00",
    ende: "2026-09-01T17:00:00+02:00",
    titel: { de: "Nachmittagsslot" },
    lat: 47.39,
    lon: 8.55,
  });
  return dir;
}

describe("liste/karte past-cut SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;
  let instanceDir = "";

  beforeAll(async () => {
    instanceDir = writePastCutFixture();
    build(instanceDir);
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: instanceDir,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
    if (instanceDir !== "") {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });

  it("does not snapshot Aktivität or mixed list/map files", () => {
    expect(existsSync(join(clientDist, "de/liste/aktivitaet/index.html"))).toBe(
      false,
    );
    expect(existsSync(join(clientDist, "de/karte/aktivitaet/index.html"))).toBe(
      false,
    );
    const htmlFiles = listHtml(join(clientDist, "de"));
    expect(htmlFiles.some((p) => p.includes("/liste/aktivitaet/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/karte/aktivitaet/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/liste/kategorie/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/karte/kategorie/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/liste/quartier/"))).toBe(false);
    expect(existsSync(join(clientDist, "de/liste/treffpunkt/index.html"))).toBe(
      true,
    );
    expect(existsSync(join(clientDist, "de/karte/treffpunkt/index.html"))).toBe(
      true,
    );
    expect(existsSync(join(clientDist, "de/liste/ressource/index.html"))).toBe(
      true,
    );
  });

  it("hides the morning one-off and keeps the running event at 15:00", async () => {
    const liste = await fetchSsr(origin, "/de/liste/aktivitaet/");
    expect(liste.status).toBe(200);
    expect(liste.headers.get("cache-control")).toMatch(/no-store/);
    const listeHtml = await liste.text();
    expect(listeHtml).toContain("Nachmittagsslot");
    expect(listeHtml).not.toContain("Morgenslot");
    expect(listeHtml).toContain('href="/de/aktivitaet/running/"');
    expect(listeHtml).not.toContain('href="/de/aktivitaet/morning/"');

    const karte = await fetchSsr(origin, "/de/karte/aktivitaet/");
    expect(karte.status).toBe(200);
    expect(karte.headers.get("cache-control")).toMatch(/no-store/);
    const karteHtml = await karte.text();
    expect(karteHtml).toContain("Nachmittagsslot");
    expect(karteHtml).not.toContain("Morgenslot");
    expect(mapFeatures(karteHtml).map((f) => f.properties.id)).toEqual([
      "ak_running",
    ]);
  });

  it("does not send no-store on Treffpunkt list without zeit", async () => {
    const response = await fetchSsr(origin, "/de/liste/treffpunkt/");
    expect(response.status).toBe(200);
    const header = response.headers.get("cache-control");
    expect(header ?? "").not.toMatch(/no-store/);
  });
});
```

In `core/web/test/build-liste.test.ts`, add SSR imports (`fetchSsr`, `startSsrServer`) and replace the `aktivitaetListe` `readFileSync` block with a Node fetch after `build(dir)`, using `CHREISPLUS_INSTANCE: dir` and `CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00"`. Keep expecting **Keine Einträge.** and `noindex` (paging fixture has no Aktivitäten). Close the server in `finally`. Leave Treffpunkt files on disk.

In `core/web/test/build-karte.test.ts`, after each `build(dir)` that currently reads `de/karte/aktivitaet/index.html`, start SSR with that `dir` and `fetchSsr(origin, "/de/karte/aktivitaet/")`. Keep `mapFeatures` assertions (`ak_eigen` still has `start: "2026-09-01T18:00:00+02:00"`, which remains at 10:30). Keep Ressource reads from dist.

In `core/web/test/build-diagnosis.test.ts`, change:

```ts
      expect(
        existsSync(join(clientDist, "de/liste/aktivitaet/index.html")),
      ).toBe(true);
```

to `false`. Replace `akListe` `readFileSync` with `fetchSsr(server.origin, "/de/liste/aktivitaet/")` (server already starts in that test). Replace `mixedQ` `readFileSync` of `de/liste/quartier/testquartier/index.html` with `fetchSsr(server.origin, "/de/liste/quartier/testquartier/")`. Keep Treffpunkt/Ressource dist reads.

In `core/web/test/build-beispiel.test.ts`, the mixed `de/liste/kategorie/{hitKey}/index.html` `existsSync`/`readFileSync` must use `startSsrServer` + `fetchSsr(origin, \`/de/liste/kategorie/${hitKey}/\`)`. Expect **no** dist file at that path. Keep Treffpunkt map dist read.

In `core/web/test/abo-panel.test.ts`, move these dist paths to the existing `positiveSsr` / SSR suppress lists:

- `de/liste/aktivitaet/index.html` → `/de/liste/aktivitaet/`
- `de/liste/aktivitaet/kategorie/food/index.html` → `/de/liste/aktivitaet/kategorie/food/`
- `de/karte/aktivitaet/index.html` → `/de/karte/aktivitaet/`
- `de/liste/quartier/testquartier/index.html` → `/de/liste/quartier/testquartier/`
- `de/liste/aktivitaet/kategorie/food+meet/index.html` → `/de/liste/aktivitaet/kategorie/food+meet/`
- `de/liste/aktivitaet/kategorie/meet/quartier/testquartier/index.html` → `/de/liste/aktivitaet/kategorie/meet/quartier/testquartier/`

The test `"suppresses calendar on activity-only multi-category liste filter"` must `readSsr` `/de/liste/aktivitaet/kategorie/food+meet/`. Keep Treffpunkt/Ressource/hub dist reads.

In `core/web/test/abo-panel-empty-build.test.ts`, after `build(dir)`, start SSR and `fetchSsr` `/de/liste/aktivitaet/` instead of reading the dist file. Same empty-copy assertions.

- [ ] **Step 6: Run SSR and migrated build tests**

From `core/web`:

```bash
npx vitest run test/liste-karte-past-cut-ssr.test.ts test/build-liste.test.ts test/build-karte.test.ts test/build-diagnosis.test.ts test/abo-panel.test.ts test/abo-panel-empty-build.test.ts -v
```

Expected: PASS. `build-beispiel` only when `CHREISPLUS_BEISPIEL_BUILD` is set.

- [ ] **Step 7: Set spec status and typecheck**

Change `docs/superpowers/specs/2026-09-18-liste-karte-past-cut-design.md` status from `draft for review` to `accepted`.

```bash
npx tsc --noEmit
```

Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add core/web/src/lib/filter/enumerate.ts core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/test/filter.test.ts core/web/test/liste-karte-past-cut-ssr.test.ts core/web/test/build-liste.test.ts core/web/test/build-karte.test.ts core/web/test/build-diagnosis.test.ts core/web/test/build-beispiel.test.ts core/web/test/abo-panel.test.ts core/web/test/abo-panel-empty-build.test.ts docs/superpowers/specs/2026-09-18-liste-karte-past-cut-design.md
git commit -m "$(cat <<'EOF'
feat(web): serve Aktivität list and map at request time

Stop snapshotting browse URLs that can include Aktivitäten so a finished morning event is gone at 16:01 without waiting for the next deploy.
EOF
)"
```

---

## Spec coverage (self-review)

| Spec | Task |
|---|---|
| §1 hide finished on Liste/Karte at `resolveNow()` | 3, 6 |
| §1 no Vergangene anzeigen / no extra URL / no client hide | no task implements them |
| §1 keep running, future, untimed | 3 |
| §1 Treffpunkt/Ressource never drop for time | 3 |
| §1 Zeit chips unchanged | 3 (existing heute test) |
| §3.1 `openRemainingWindow` | 1 |
| §3.2 `applyFilter` null-cal `cutPast` | 3 |
| §3.2 `cutPast: false` sitemap/agenda | 3 |
| §3.3 `browseNeedsRequestClock` | 2, 6 |
| §3.3 never snapshot Aktivität/mixed/`zeit` | 6 |
| §3.3 floor Treffpunkt/Ressource only | 6 |
| §3.3 Cache-Control | 6 |
| §3.4 sitemap type directory + remaining pages | 4 |
| §3.4 Abo `cutPast` true | 5 |
| §3.5 empty / 404 / 2100 | 3, 6 |
| §8 SSR Node handler remaining + no dist files | 6 |
| §2 / §9 follow-ups | no task implements them |
