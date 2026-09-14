# Agenda Request Clock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agenda and time-filtered list/map answer «was läuft demnächst?» from request time in `Europe/Zurich`, with a no-JS past disclosure on agenda only, and no frozen HTML for those URLs.

**Architecture:** Split clocks: `resolveNow()` drives `windowFor` / remaining / past-cut; `resolveBuildInstant()` stays on page Stand and Abo batch. `applyFilter` gains `now` + `cutPast`. Agenda SSR partitions calendar rows; `filter-prerender` stops snapshotting agenda and `zeit/` list/map paths.

**Tech Stack:** Astro 7, TypeScript, Vitest, existing `@astrojs/node` handler, `core/web` build harness.

**Spec:** `docs/superpowers/specs/2026-09-14-agenda-request-clock-design.md`

## Global Constraints

- `core/web/` never imports or hardcodes `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- Do not change Caddy routing.
- Do not implement hosting cron.
- Do not drive Abo mail windows from request `now` (batch keeps `buildInstant` as `now` with `cutPast: false`).
- No `vergangen` path segment or query string.
- No `client:` islands; `<details>`/`<summary>` only.
- German summary copy is exactly `Vergangene anzeigen (${n})` with past **row** count.
- Do not modify or commit unrelated dirty files (`.superpowers/sdd/progress.md`, `docs/superpowers/plans/2026-09-14-quellenverzeichnis.md`).

---

## File Map

- `core/web/src/lib/zeit/now.ts` — `resolveNow()` (`CHREISPLUS_NOW` or wall clock; never `build-meta.json`)
- `core/web/src/lib/zeit/windows.ts` — `windowFor({ zeit, mount, now })`; `remainingWindow`
- `core/web/src/lib/zeit/overlap.ts` — `isPastOccurrence`
- `core/web/src/lib/zeit/rows.ts` — `partitionAgendaRows`, `agendaDayGroups`
- `core/web/src/lib/filter/apply.ts` — `ApplyFilterOptions.now` + `cutPast`
- `core/web/src/lib/abo/additions.ts` — pass `{ mount: "liste", now: through, cutPast: false }`
- `core/web/src/lib/agenda/sitemap.ts`, `liste/sitemap.ts`, `karte/sitemap.ts`, `detail/seo-files.ts` — loc helpers take `now`, `cutPast: false`
- `core/web/src/lib/filter/enumerate.ts` — skip mount `agenda` and `state.zeit !== null`
- `core/web/src/lib/agenda/enumerate.ts` — `staticAgendaFilterPaths` returns `[]`
- `core/web/src/integrations/filter-prerender.ts` — drop agenda paths
- `core/web/src/pages/de/agenda/index.astro` — `prerender = false`
- `core/web/src/components/AgendaSeite.astro`, `ListeSeite.astro`, `KarteSeite.astro`, `pages/de/liste/[...pfad].astro` — `resolveNow` for windows; Stand still `buildInstant`
- `core/web/src/styles/liste.css` — `.agenda-past`
- `core/web/test/zeit.test.ts`, `filter.test.ts`, `agenda.test.ts` — unit
- `core/web/test/helpers/ssr-handler.ts` — shared Node fetch for agenda HTML
- `core/web/test/agenda-ssr.test.ts` — spec §9 SSR proofs
- `core/web/test/ssr-parity.test.ts`, `abo-panel.test.ts`, `build-diagnosis.test.ts`, `theme-beispiel.test.ts` — stop `readDist` of agenda/`zeit` files
- `core/web/test/helpers/build-harness.ts` — set `CHREISPLUS_NOW` alongside `CHREISPLUS_BUILD_TIME`
- `core/web/README.md` — clocks and prerender set

---

### Task 1: Clock helpers (`resolveNow`, `remainingWindow`, `isPastOccurrence`)

**Files:**
- Create: `core/web/src/lib/zeit/now.ts`
- Modify: `core/web/src/lib/zeit/windows.ts`
- Modify: `core/web/src/lib/zeit/overlap.ts`
- Modify: `core/web/test/zeit.test.ts`

**Interfaces:**
- Consumes: `TimeWindow` from `windows.ts`; `getZurichParts` unchanged
- Produces:
  - `export function resolveNow(env?: NodeJS.ProcessEnv, now?: () => Date): Date`
  - `export function remainingWindow(cal: TimeWindow, now: Date): TimeWindow | null`
  - `export function isPastOccurrence(occ: { start: Date; ende: Date | null }, now: Date): boolean`
  - `windowFor` still uses `buildInstant` until Task 2 (do not rename in this task)

- [ ] **Step 1: Write the failing tests**

In `core/web/test/zeit.test.ts`, add imports and describes **after** the existing `formatAgendaPageStand` block (keep `windowFor` tests untouched):

```ts
import { resolveNow } from "../src/lib/zeit/now";
import { remainingWindow } from "../src/lib/zeit/windows";
import { isPastOccurrence } from "../src/lib/zeit/overlap";
```

```ts
describe("resolveNow", () => {
  it("parses CHREISPLUS_NOW", () => {
    const d = resolveNow({ CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00" });
    expect(d.toISOString()).toBe("2026-09-01T13:00:00.000Z");
  });

  it("uses now() when CHREISPLUS_NOW is unset", () => {
    const fixed = new Date("2026-09-01T12:00:00.000Z");
    expect(resolveNow({}, () => fixed).toISOString()).toBe(fixed.toISOString());
  });

  it("ignores CHREISPLUS_BUILD_TIME and build-meta.json", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-now-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "build-meta.json"),
      `${JSON.stringify({ buildInstant: "2020-01-01T00:00:00.000Z" })}\n`,
    );
    const fixed = new Date("2026-09-01T15:00:00.000Z");
    const d = resolveNow(
      {
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_BUILD_TIME: "2020-06-01T00:00:00.000Z",
        NODE_ENV: "production",
      },
      () => fixed,
    );
    expect(d.toISOString()).toBe(fixed.toISOString());
  });

  it("throws on invalid CHREISPLUS_NOW", () => {
    expect(() => resolveNow({ CHREISPLUS_NOW: "not-a-date" })).toThrow(
      /Invalid CHREISPLUS_NOW/,
    );
  });
});

describe("remainingWindow", () => {
  const heute: TimeWindow = {
    start: new Date("2026-09-01T00:00:00+02:00"),
    end: new Date("2026-09-02T00:00:00+02:00"),
  };

  it("starts at now when now is inside the calendar day", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const w = remainingWindow(heute, now)!;
    expect(iso(w.start)).toBe(now.toISOString());
    expect(iso(w.end)).toBe(heute.end.toISOString());
  });

  it("equals the calendar when now is before the window", () => {
    const weekend: TimeWindow = {
      start: new Date("2026-09-05T00:00:00+02:00"),
      end: new Date("2026-09-07T00:00:00+02:00"),
    };
    const tue = new Date("2026-09-01T15:00:00+02:00");
    const w = remainingWindow(weekend, tue)!;
    expect(iso(w.start)).toBe(weekend.start.toISOString());
    expect(iso(w.end)).toBe(weekend.end.toISOString());
  });

  it("returns null when now is at or after the calendar end", () => {
    expect(remainingWindow(heute, heute.end)).toBeNull();
  });
});

describe("isPastOccurrence", () => {
  const now = new Date("2026-09-01T15:00:00+02:00");

  it("keeps a running event", () => {
    expect(
      isPastOccurrence(
        {
          start: new Date("2026-09-01T14:00:00+02:00"),
          ende: new Date("2026-09-01T17:00:00+02:00"),
        },
        now,
      ),
    ).toBe(false);
  });

  it("treats ende === now as past", () => {
    expect(
      isPastOccurrence(
        {
          start: new Date("2026-09-01T14:00:00+02:00"),
          ende: now,
        },
        now,
      ),
    ).toBe(true);
  });

  it("treats a point before now as past", () => {
    expect(
      isPastOccurrence(
        { start: new Date("2026-09-01T14:00:00+02:00"), ende: null },
        now,
      ),
    ).toBe(true);
  });

  it("treats a point at now as not past", () => {
    expect(isPastOccurrence({ start: now, ende: null }, now)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/zeit.test.ts -t "resolveNow|remainingWindow|isPastOccurrence"`

Expected: FAIL (cannot find module `now.ts` and `remainingWindow` / `isPastOccurrence` not exported)

- [ ] **Step 3: Write minimal implementation**

Create `core/web/src/lib/zeit/now.ts`:

```ts
export function resolveNow(
  env: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
): Date {
  const raw = env.CHREISPLUS_NOW;
  if (raw === undefined || raw === "") {
    return now();
  }
  const instant = new Date(raw);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid CHREISPLUS_NOW: ${raw}`);
  }
  return instant;
}
```

Append to `core/web/src/lib/zeit/windows.ts`:

```ts
export function remainingWindow(cal: TimeWindow, now: Date): TimeWindow | null {
  const startMs = Math.max(cal.start.getTime(), now.getTime());
  if (startMs >= cal.end.getTime()) {
    return null;
  }
  return { start: new Date(startMs), end: cal.end };
}
```

Append to `core/web/src/lib/zeit/overlap.ts`:

```ts
export function isPastOccurrence(
  occ: { start: Date; ende: Date | null },
  now: Date,
): boolean {
  if (occ.ende !== null) {
    return occ.ende.getTime() <= now.getTime();
  }
  return occ.start.getTime() < now.getTime();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/zeit.test.ts`

Expected: PASS (existing `windowFor` tests still use `buildInstant`)

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/zeit/now.ts core/web/src/lib/zeit/windows.ts core/web/src/lib/zeit/overlap.ts core/web/test/zeit.test.ts
git commit -m "$(cat <<'EOF'
feat(web): add request-time clock helpers for agenda windows

EOF
)"
```

---

### Task 2: `windowFor` + `applyFilter` `cutPast`

**Files:**
- Modify: `core/web/src/lib/zeit/windows.ts`
- Modify: `core/web/src/lib/filter/apply.ts`
- Modify: `core/web/src/lib/abo/additions.ts`
- Modify: `core/web/src/lib/agenda/sitemap.ts`
- Modify: `core/web/src/lib/liste/sitemap.ts`
- Modify: `core/web/src/lib/karte/sitemap.ts`
- Modify: `core/web/src/lib/detail/seo-files.ts`
- Modify: `core/web/src/lib/filter/enumerate.ts`
- Modify: `core/web/src/components/AgendaSeite.astro`
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Modify: `core/web/src/pages/de/liste/[...pfad].astro`
- Modify: `core/web/test/zeit.test.ts`
- Modify: `core/web/test/filter.test.ts`
- Modify: `core/web/test/agenda.test.ts`
- Modify: `core/web/test/karte.test.ts`

**Interfaces:**
- Consumes: `resolveNow`, `remainingWindow` from Task 1
- Produces:
  - `windowFor(args: { zeit: ZeitFacette | null; mount: BrowseMount; now: Date }): TimeWindow | null`
  - `export type ApplyFilterOptions = { mount: BrowseMount; now: Date; cutPast?: boolean }` (`cutPast` default `true`)
  - Sitemap/enumerate loc helpers: last instant parameter renamed `now`; zeit hit tests use `cutPast: false`
  - Pages still pass `now: resolveBuildInstant()` until Task 3 (compile-only clock swap)

- [ ] **Step 1: Write the failing tests**

In `describe("windowFor")` in `core/web/test/zeit.test.ts`, replace every `buildInstant:` key with `now:` (nine `windowFor` calls). Rename the test `heute is the build calendar day` to `heute is the clock calendar day`.

In `core/web/test/filter.test.ts`, replace `{ mount, buildInstant }` with `{ mount, now: buildInstant }` in the two existing time-filter tests, then append:

```ts
  it("cutPast drops a finished morning activity from heute at 15:00", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const morning = entity({
      id: "ak_morning",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const entities = [park, morning];
    const state: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      zeit: "heute",
      page: 1,
    };
    const byId = indexById(entities);
    expect(
      applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        cutPast: true,
      }).map((e) => e.id),
    ).toEqual([]);
    expect(
      applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        cutPast: false,
      }).map((e) => e.id),
    ).toEqual(["ak_morning"]);
  });
```

In `core/web/test/agenda.test.ts` and `core/web/test/karte.test.ts` and the `listLocs` test in `filter.test.ts`, rename the `buildInstant` **argument variable** only if the loc function parameter is renamed in the same task (call sites must pass `now:` as the last positional Date — keep the same Date value `2026-09-01T10:00:00+02:00`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/zeit.test.ts test/filter.test.ts test/agenda.test.ts test/karte.test.ts`

Expected: FAIL (`buildInstant` does not exist on `windowFor` / `ApplyFilterOptions` after you change tests first; or excess property `now` if implementation is still old)

- [ ] **Step 3: Write minimal implementation**

`windows.ts` — rename the argument:

```ts
export function windowFor(args: {
  zeit: ZeitFacette | null;
  mount: BrowseMount;
  now: Date;
}): TimeWindow | null {
  const { zeit, mount, now } = args;
  const today = getZurichParts(now);
  // rest of the function unchanged
```

`apply.ts` — delete the `build-instant` import. Do not call `resolveBuildInstant` here:

```ts
import { resolveNow } from "../zeit/now";
import { occurrences } from "../zeit/occurrences";
import { type BrowseMount, remainingWindow, windowFor } from "../zeit/windows";

export type ApplyFilterOptions = {
  mount: BrowseMount;
  now: Date;
  cutPast?: boolean;
};

export function applyFilter(
  entities: JoinedEntity[],
  state: FilterState,
  byId: Map<string, JoinedEntity>,
  options?: ApplyFilterOptions,
): JoinedEntity[] {
  const cal = options
    ? windowFor({
        zeit: state.zeit,
        mount: options.mount,
        now: options.now,
      })
    : state.zeit !== null
      ? windowFor({
          zeit: state.zeit,
          mount: "liste",
          now: resolveNow(),
        })
      : null;
  const clock = options?.now ?? resolveNow();
  const cutPast = options?.cutPast ?? true;
  const window =
    cal === null ? null : cutPast ? remainingWindow(cal, clock) : cal;
  const timeWindowEmpty = cal !== null && window === null;

  return entities.filter((entity) => {
    if (timeWindowEmpty) {
      return false;
    }
    if (window !== null) {
      if (entity.entitaet !== "aktivitaet") {
        return false;
      }
      if (occurrences(entity, window).length === 0) {
        return false;
      }
    }
    // remainder of the existing typ/kategorie/quartier checks unchanged
```

`additions.ts` — replace the bare `applyFilter` call:

```ts
  const filtered = applyFilter(input.entities, input.state, input.byId, {
    mount: "liste",
    now: input.through,
    cutPast: false,
  });
```

Sitemap files — rename parameter `buildInstant` → `now`, default `resolveNow()` instead of `resolveBuildInstant()`, and pass:

```ts
{ mount: "liste" /* or karte/agenda */, now, cutPast: false }
```

`seo-files.ts` — `input.buildInstant ?? resolveBuildInstant()` used only if other callers still need it for Stand; loc helpers should receive `input.now ?? resolveNow()`. Keep `buildSeoFiles` accepting optional `now?: Date` (and you may leave unused `buildInstant` on the input type until nothing passes it — if `detail.test.ts` still passes `buildInstant:`, rename that key to `now` with the same Date).

`enumerate.ts` — `applyFilter(..., { mount, now: resolveNow(..., "build" is wrong), cutPast: false })`. Use:

```ts
  const now = resolveNow();
  // ...
  applyFilter(entities, state, byId, { mount, now, cutPast: false })
```

Remove `resolveBuildInstant` from `enumerate.ts`.

Pages (AgendaSeite, ListeSeite, KarteSeite, liste `[...pfad]`) — mechanical:

```ts
const buildInstant = resolveBuildInstant();
const filtered = applyFilter(entities, state, byId, {
  mount: "agenda", // or liste/karte
  now: buildInstant,
});
```

Agenda `windowFor({ zeit: state.zeit, mount: "agenda", now: buildInstant })`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/zeit.test.ts test/filter.test.ts test/agenda.test.ts test/karte.test.ts test/abo-additions.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/zeit/windows.ts core/web/src/lib/filter/apply.ts core/web/src/lib/abo/additions.ts core/web/src/lib/agenda/sitemap.ts core/web/src/lib/liste/sitemap.ts core/web/src/lib/karte/sitemap.ts core/web/src/lib/detail/seo-files.ts core/web/src/lib/filter/enumerate.ts core/web/src/components/AgendaSeite.astro core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/src/pages/de/liste/[...pfad].astro core/web/test/zeit.test.ts core/web/test/filter.test.ts core/web/test/agenda.test.ts core/web/test/karte.test.ts core/web/test/detail.test.ts
git commit -m "$(cat <<'EOF'
feat(web): drive time filters from now with an explicit past-cut

EOF
)"
```

---

### Task 3: Agenda partition, `<details>`, request `now` on browse pages

**Files:**
- Modify: `core/web/src/lib/zeit/rows.ts`
- Modify: `core/web/src/components/AgendaSeite.astro`
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Modify: `core/web/src/pages/de/liste/[...pfad].astro`
- Modify: `core/web/src/pages/de/agenda/index.astro`
- Modify: `core/web/src/styles/liste.css`
- Modify: `core/web/test/zeit.test.ts`
- Modify: `core/web/test/helpers/build-harness.ts`

**Interfaces:**
- Consumes: `agendaRows`, `remainingWindow`, `isPastOccurrence`, `resolveNow`, `applyFilter` `cutPast`
- Produces:
  - `export function partitionAgendaRows(rows: AgendaRow[], remaining: TimeWindow | null, now: Date): { remaining: AgendaRow[]; past: AgendaRow[] }`
  - `export function agendaDayGroups(rows: AgendaRow[]): [string, AgendaRow[]][]`
  - Agenda page: `applyFilter(..., { mount: "agenda", now, cutPast: false })`; Stand still `formatAgendaPageStand(resolveBuildInstant())`
  - List/map: `now: resolveNow()`, `cutPast` default true
  - `export const prerender = false` on `pages/de/agenda/index.astro`

- [ ] **Step 1: Write the failing tests**

Append to `core/web/test/zeit.test.ts`:

```ts
import {
  agendaDayGroups,
  agendaRows,
  partitionAgendaRows,
} from "../src/lib/zeit/rows";

describe("partitionAgendaRows", () => {
  const now = new Date("2026-09-01T15:00:00+02:00");
  const cal: TimeWindow = {
    start: new Date("2026-09-01T00:00:00+02:00"),
    end: new Date("2026-09-02T00:00:00+02:00"),
  };
  const remaining = remainingWindow(cal, now)!;

  it("puts finished morning in past and running event in remaining", () => {
    const morning = ak({
      id: "ak_am",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const running = ak({
      id: "ak_run",
      start: "2026-09-01T14:00:00+02:00",
      ende: "2026-09-01T17:00:00+02:00",
    });
    const rows = agendaRows([morning, running], cal);
    const split = partitionAgendaRows(rows, remaining, now);
    expect(split.past.map((r) => r.entity.id)).toEqual(["ak_am"]);
    expect(split.remaining.map((r) => r.entity.id)).toEqual(["ak_run"]);
  });
});
```

(`ak` already exists in this file.)

- [ ] **Step 2: Run the new test to verify it fails**

Run: `cd core/web && npx vitest run test/zeit.test.ts -t "partitionAgendaRows"`

Expected: FAIL (`partitionAgendaRows` is not exported)

- [ ] **Step 3: Implement partition + page wiring**

Add to `rows.ts`:

```ts
import { isPastOccurrence } from "./overlap";
import type { TimeWindow } from "./windows";

export function agendaDayGroups(
  rows: AgendaRow[],
): [string, AgendaRow[]][] {
  const groups = new Map<string, AgendaRow[]>();
  for (const row of rows) {
    const group = groups.get(row.dayKey);
    if (group === undefined) {
      groups.set(row.dayKey, [row]);
    } else {
      group.push(row);
    }
  }
  return [...groups];
}

export function partitionAgendaRows(
  rows: AgendaRow[],
  remaining: TimeWindow | null,
  now: Date,
): { remaining: AgendaRow[]; past: AgendaRow[] } {
  const remainingRows: AgendaRow[] = [];
  const pastRows: AgendaRow[] = [];
  for (const row of rows) {
    if (
      remaining !== null &&
      intervalsOverlap(
        row.occurrence.start,
        row.occurrence.ende,
        remaining,
      )
    ) {
      remainingRows.push(row);
    } else if (isPastOccurrence(row.occurrence, now)) {
      pastRows.push(row);
    }
  }
  return { remaining: remainingRows, past: pastRows };
}
```

(`intervalsOverlap` is already imported in `rows.ts`. Do not import unused `remainingWindow` if only the caller computes it.)

`AgendaSeite.astro` frontmatter (replace the current `buildInstant` / `filtered` / `window` / `rows` / `dayGroups` / `uniqueEntities` / `noindex` block):

```ts
import { resolveNow } from "../lib/zeit/now";
import {
  agendaDayGroups,
  agendaRows,
  partitionAgendaRows,
} from "../lib/zeit/rows";
import { remainingWindow, windowFor } from "../lib/zeit/windows";

const buildInstant = resolveBuildInstant();
const now = resolveNow();
const filtered = applyFilter(entities, state, byId, {
  mount: "agenda",
  now,
  cutPast: false,
});
const cal = windowFor({ zeit: state.zeit, mount: "agenda", now });
if (cal === null) {
  throw new Error("Agenda requires a time window");
}
const remaining = remainingWindow(cal, now);
const split = partitionAgendaRows(agendaRows(filtered, cal), remaining, now);
const rows = split.remaining;
const pastRows = split.past;
const dayGroups = agendaDayGroups(rows);
const pastDayGroups = agendaDayGroups(pastRows);
const seenEntities = new Set<(typeof entities)[number]>();
const uniqueEntities = rows.flatMap((row) => {
  if (seenEntities.has(row.entity)) {
    return [];
  }
  seenEntities.add(row.entity);
  return [row.entity];
});
const noindex = rows.length === 0 && pastRows.length === 0;
```

Keep `stand = formatAgendaPageStand(buildInstant)`.

`AboPanel empty={rows.length === 0}`.

In the body, after the Stand `<p>`, before the remaining list:

```astro
      {pastRows.length > 0 && (
        <details class="agenda-past">
          <summary>Vergangene anzeigen ({pastRows.length})</summary>
          {pastDayGroups.map(([dayKey, dayRows]) => (
            <section class="agenda-day">
              <h2><time datetime={dayKey}>{dayFormatter.format(dayRows[0].occurrence.start)}</time></h2>
              <ul>
                {dayRows.map(({ entity, occurrence }) => (
                  <li>
                    <article>
                      <h3>
                        <a href={entityPath("aktivitaet", slugOf(entity), base)}>{titelDe(entity)}</a>
                      </h3>
                      <p>
                        <time datetime={occurrence.start.toISOString()}>
                          {timeFormatter.format(occurrence.start)}
                        </time>
                        {occurrence.ende !== null && (
                          <>
                            {"–"}
                            <time datetime={occurrence.ende.toISOString()}>
                              {timeFormatter.format(occurrence.ende)}
                            </time>
                          </>
                        )}
                      </p>
                    </article>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </details>
      )}
      {rows.length === 0 ? (
        <p>Keine Einträge.</p>
      ) : (
        dayGroups.map(([dayKey, dayRows]) => (
          /* existing remaining day markup unchanged */
```

ListeSeite, KarteSeite, liste `[...pfad]`:

```ts
import { resolveNow } from "...";
const now = resolveNow();
applyFilter(entities, state, byId, { mount: "liste" /* or karte */, now })
```

Remove unused `resolveBuildInstant` from list/map if Stand is not shown there.

`pages/de/agenda/index.astro` — add after the frontmatter start:

```ts
export const prerender = false;
```

`liste.css`:

```css
.agenda-past {
  margin-top: 1rem;
}

.agenda-past summary {
  cursor: pointer;
  font-size: 1rem;
  font-weight: 600;
}
```

`build-harness.ts` — in both `sanitizedBuildEnv` and `build()`, set:

```ts
CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
```

(same string as `CHREISPLUS_BUILD_TIME`) so prerender snapshots stay on the fixture calendar until Task 4 removes those files. Also add `CHREISPLUS_NOW` to the `ssr-parity.test.ts` `build()` env in this task if that file inlines env (it currently sets only `CHREISPLUS_BUILD_TIME`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/zeit.test.ts test/filter.test.ts test/agenda.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/zeit/rows.ts core/web/src/components/AgendaSeite.astro core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/src/pages/de/liste/[...pfad].astro core/web/src/pages/de/agenda/index.astro core/web/src/styles/liste.css core/web/test/zeit.test.ts core/web/test/helpers/build-harness.ts core/web/test/ssr-parity.test.ts
git commit -m "$(cat <<'EOF'
feat(web): show agenda from request time with a past details disclosure

EOF
)"
```

---

### Task 4: SSR-only time-dependent URLs, test migration, README

**Files:**
- Modify: `core/web/src/lib/filter/enumerate.ts`
- Modify: `core/web/src/lib/agenda/enumerate.ts`
- Modify: `core/web/src/integrations/filter-prerender.ts`
- Create: `core/web/test/helpers/ssr-handler.ts`
- Create: `core/web/test/agenda-ssr.test.ts`
- Modify: `core/web/test/ssr-parity.test.ts`
- Modify: `core/web/test/abo-panel.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/theme-beispiel.test.ts`
- Modify: `core/web/test/filter.test.ts`
- Modify: `core/web/README.md`

**Interfaces:**
- Consumes: Task 3 pages (`resolveNow`, `prerender = false` on agenda index)
- Produces: no `dist/client/de/agenda/**` files; no list/map files whose path contains `/zeit/`; `staticAgendaFilterPaths` → `[]`; `fetchSsr(origin, path)` helper

- [ ] **Step 1: Write the failing tests**

Replace `describe("staticAgendaFilterPaths")` in `filter.test.ts` with:

```ts
describe("staticAgendaFilterPaths", () => {
  it("emits no agenda snapshot paths", () => {
    const activity = entity({
      id: "ak_agenda",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
      kategorien: ["meet"],
    });
    expect(staticAgendaFilterPaths([activity], ["meet"], [])).toEqual([]);
  });
});
```

In `staticFilterPathsWithHits` tests: for mount `"liste"`, assert **no** pfad contains `zeit/`. Change the test that called `staticFilterPathsWithHits(..., "agenda")` for type-page-1 floor to `mount: "liste"` (keep expecting `treffpunkt` / `aktivitaet` / `ressource` page-1).

Create `core/web/test/helpers/ssr-handler.ts`:

```ts
import { createServer, type Server } from "node:http";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { webRoot } from "./build-harness";

type Handler = (
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
) => void;

export async function startSsrServer(env: NodeJS.ProcessEnv): Promise<{
  origin: string;
  close: () => Promise<void>;
}> {
  const saved: Record<string, string | undefined> = {};
  for (const key of [
    "CHREISPLUS_INSTANCE",
    "CHREISPLUS_BUILD_TIME",
    "CHREISPLUS_NOW",
    "ASTRO_NODE_AUTOSTART",
  ]) {
    saved[key] = process.env[key];
  }
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }
  const { handler } = (await import(
    pathToFileURL(join(webRoot, "dist", "server", "entry.mjs")).href
  )) as { handler: Handler };
  const server: Server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind SSR test server");
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    },
  };
}

export async function fetchSsr(
  origin: string,
  pathname: string,
): Promise<Response> {
  return fetch(`${origin}${pathname}`);
}
```

Create `core/web/test/agenda-ssr.test.ts`:

```ts
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  buildWithGermanSeriesFixture,
  clientDist,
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

describe("agenda request-time SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    buildWithGermanSeriesFixture();
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: mini,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
  });

  it("does not snapshot agenda or zeit list/map files", () => {
    expect(existsSync(join(clientDist, "de/agenda/index.html"))).toBe(false);
    const htmlFiles = listHtml(join(clientDist, "de"));
    expect(htmlFiles.some((p) => p.includes("/agenda/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/zeit/"))).toBe(false);
  });

  it("serves agenda HTML from Node with past details at 15:00", async () => {
    const response = await fetchSsr(origin, "/de/agenda/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("<time datetime=\"2026-09-01T08:30:00.000Z\"");
    expect(html).toContain("Stand: 01.09.2026, 10:30");
  });
});
```

If the mini/german-series fixture has no 09:00–10:00 activity, do **not** invent live Zürich data. Add a dedicated unit already in Task 3 for the 09:00 vs 14:00 split. For SSR, assert:

- 200 on `/de/agenda/` and `/de/agenda/zeit/heute/`
- Stand datetime is buildInstant (`2026-09-01T08:30:00.000Z`), not 15:00
- when `CHREISPLUS_NOW` is `2026-09-01T22:00:00+02:00` and remaining is empty but calendar had hits, HTML contains both `Keine Einträge.` and `<details class="agenda-past"` **only if** the german-series/mini data actually has a finished occurrence that day. If the fixture’s only timed activity is 18:00, use `CHREISPLUS_NOW=2026-09-01T19:00:00+02:00` so 18:00 is past: then expect `<details` and `Keine Einträge.`

Check mini `ak_kurs` / `ak_woche` start times in `core/web/test/fixtures/mini-instance` and `german-series` before writing the 22:00 case; pick a `CHREISPLUS_NOW` after that start.

Also add to this file (second `describe` with `CHREISPLUS_NOW` before the first event of the day): HTML has **no** `<details class="agenda-past"`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/filter.test.ts test/agenda-ssr.test.ts`

Expected: FAIL (`staticAgendaFilterPaths` still emits `zeit/heute`; `de/agenda/index.html` still exists)

- [ ] **Step 3: Implement emit skip + migrate HTML tests**

`agenda/enumerate.ts`:

```ts
export function staticAgendaFilterPaths(
  _entities: JoinedEntity[],
  _keys: string[],
  _quartierSlugs: string[],
): { params: { pfad: string } }[] {
  return [];
}
```

`enumerate.ts` `staticFilterPathsWithHits`: if `mount === "agenda"` return `[]` immediately (type-page-1 floor is list/map only). In the state loop, `if (state.zeit !== null) continue;`. Keep the type-page-1 floor for `liste` and `karte`.

`filter-prerender.ts` — remove the `staticAgendaFilterPaths` spread from `enumerateHitPaths`.

Refactor `ssr-parity.test.ts` to import `startSsrServer` / `fetchSsr` from `helpers/ssr-handler.ts` (delete its local copies). Keep the existing list hit/empty assertions. Add:

```ts
  it("does not prerender zeit list pages", () => {
    expect(
      existsSync(join(clientDist, "de/liste/aktivitaet/zeit/heute/index.html")),
    ).toBe(false);
  });
```

`abo-panel.test.ts`: for every `readDist("de/agenda/...")`, fetch via the shared SSR server started in `beforeAll` after `buildWithGermanSeriesFixture()`. Keep `readDist` for liste/karte **without** `zeit`. Calendar matrix rows that pointed at agenda files become `await fetchSsr(origin, "/de/agenda/")` etc.

`build-diagnosis.test.ts`: replace `existsSync(agendaPath)` / `readFileSync(heuteAgendaPath)` / `heuteListe` zeit files / `heuteKarte` zeit files with `fetchSsr`. Toggle href assertions stay on the SSR HTML. Sitemap loc assertions (`<loc>/de/agenda/zeit/heute/</loc>`) stay on the built `sitemap.xml` (still generated).

`theme-beispiel.test.ts`: drop `"de/agenda/index.html"` from the dist file list; after build, `startSsrServer` with the beispiel instance dir used in that test and assert the CSS variables on `await fetchSsr(origin, "/de/agenda/")`.

`core/web/README.md` — replace the paragraph that starts with `` `CHREISPLUS_BUILD_TIME` optionally freezes the agenda clock `` with:

```
`CHREISPLUS_NOW` (ISO instant) freezes the **display** clock for agenda and
`zeit` filters in tests. Production leaves it unset so Node uses the request
time. `CHREISPLUS_BUILD_TIME` / `state/build-meta.json` still freeze the visible
agenda **Stand** and Abo batch identity — not the «heute» window.

Agenda URLs and list/map URLs with `zeit/` are SSR-only (no files under
`dist/client/`). `filter-prerender` still snapshots list/map hits **without**
`zeit`. Daily builds remain required for data freshness, not for the calendar
day of the agenda.
```

Delete the sentence that agenda `zeit/heute` snapshots prove `filterPrerender` must stay for agenda. Keep the list/map snapshot rationale.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/agenda-ssr.test.ts test/ssr-parity.test.ts test/abo-panel.test.ts test/build-diagnosis.test.ts test/filter.test.ts test/agenda.test.ts test/theme-beispiel.test.ts`

Expected: PASS

Then: `cd core/web && npx vitest run`

Expected: PASS (full web suite)

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/filter/enumerate.ts core/web/src/lib/agenda/enumerate.ts core/web/src/integrations/filter-prerender.ts core/web/test/helpers/ssr-handler.ts core/web/test/agenda-ssr.test.ts core/web/test/ssr-parity.test.ts core/web/test/abo-panel.test.ts core/web/test/build-diagnosis.test.ts core/web/test/theme-beispiel.test.ts core/web/test/filter.test.ts core/web/README.md
git commit -m "$(cat <<'EOF'
feat(web): serve agenda and zeit filters from Node, not snapshots

EOF
)"
```

---

## Self-review

**Spec coverage**

| Spec | Task |
|------|------|
| §3.1 `resolveNow` / two clocks | 1, 3 |
| §3.2 `windowFor` keyed off `now` | 2 |
| §3.3 remaining + `isPastOccurrence` + `cutPast` | 1, 2 |
| Agenda `cutPast: false` + row partition | 3 |
| List/map `cutPast` default true | 3 |
| Sitemap `cutPast: false` | 2 |
| SSR-only agenda + `zeit/` | 4 |
| `<details>` copy, empty remaining, JSON-LD remaining, noindex both empty, Abo empty remaining | 3 |
| Abo batch not on request `now` | 2 (`through` + `cutPast: false`) |
| README | 4 |
| Stand ≠ window clock | 3, 4 (`agenda-ssr`) |
| A11y inventory `/de/agenda/` | still Node preview; no path change |

**Placeholders:** none. Task 4’s exact `CHREISPLUS_NOW` for the empty-remaining SSR case must be chosen from the mini fixture’s actual `start` (read the JSON; do not guess Zürich production times).

**Types:** `now` / `cutPast` / `remainingWindow` / `partitionAgendaRows` names are identical across tasks.
