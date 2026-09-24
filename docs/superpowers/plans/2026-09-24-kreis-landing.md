# Kreis-Startseite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish `/de/kreis/{n}/`, an SSR page with today’s remaining Aktivitäten (floor of nine inside the Agenda’s seven-day window), up to six Treffpunkte chosen once per publish, and **Alle anzeigen** links that keep the Kreis.

**Architecture:** `lib/kreis/landing.ts` owns parsing, selection, indexability, sitemap locs, and JSON-LD. The Astro route only loads instance data and renders. Activity rows reuse `applyFilter` + `partitionAgendaRows`. Treffpunkte are ranked with FNV-1a of the publish instant. `KreisHighlight` renders no DOM.

**Tech Stack:** Node `>=24`, Astro 7, TypeScript, Vitest. No new npm packages. Commands run from `core/web/` unless noted.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-24-kreis-landing-design.md`
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`
- Proof instance: `core/beispiel-stadt`
- The page is usable without JavaScript (real `href`s)
- Do not match stored `entity.kreis`; expand via geojson Quartiere
- Do not add a link that opens this landing (header, footer, Ort menu, or elsewhere)
- Do not design highlight content; `KreisHighlight` renders nothing
- Do not put a map, filter bar, Ansicht switch, week rail, “Vergangene anzeigen”, or Abo panel on this page
- Do not change Liste, Karte, or Agenda behavior
- Do not commit `core/web/dist/`, generated JSON, or `.cursor/`
- zsh: do not paste `# comments` on the same line as a command

---

## File map

| File | Responsibility |
|---|---|
| `core/web/src/lib/kreis/landing.ts` | Parse, paths, states, activity floor, Treffpunkt sample, indexability, locs, JSON-LD |
| `core/web/src/pages/de/kreis/[knr].astro` | SSR route |
| `core/web/src/components/KreisHighlight.astro` | Empty slot, prop `kreis: number` |
| `core/web/src/components/DetailHead.astro` | `jsonLd` optional; omit the script when absent |
| `core/web/src/lib/detail/seo-files.ts` | Spread `kreisLandingLocs` after `agendaLocs` |
| `core/web/src/styles/kreis-landing.css` | `.kreis-more` only |
| `core/web/test/kreis-landing.test.ts` | Unit tests |
| `core/web/test/kreis-landing-ssr.test.ts` | One fixture build, headings, links, 404, noindex |

---

### Task 1: Path and Kreis number parse

**Files:**
- Create: `core/web/src/lib/kreis/landing.ts`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `parseKreisKnr(segment: string | undefined, allowed: ReadonlySet<number>): number | null`
  - `kreisLandingPath(knr: number, base: string): string`

- [ ] **Step 1: Write the failing test**

Create `core/web/test/kreis-landing.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import {
  kreisLandingPath,
  parseKreisKnr,
} from "../src/lib/kreis/landing";

describe("parseKreisKnr", () => {
  const allowed = new Set([0, 4]);

  it("accepts a known number and the number 0", () => {
    expect(parseKreisKnr("4", allowed)).toBe(4);
    expect(parseKreisKnr("0", allowed)).toBe(0);
  });

  it("rejects leading zeros, unknown numbers, and non-digits", () => {
    expect(parseKreisKnr("04", allowed)).toBeNull();
    expect(parseKreisKnr("00", allowed)).toBeNull();
    expect(parseKreisKnr("99", allowed)).toBeNull();
    expect(parseKreisKnr("4a", allowed)).toBeNull();
    expect(parseKreisKnr("", allowed)).toBeNull();
    expect(parseKreisKnr(undefined, allowed)).toBeNull();
  });
});

describe("kreisLandingPath", () => {
  it("builds /de/kreis/{n}/ with the base prefix", () => {
    expect(kreisLandingPath(4, "/")).toBe("/de/kreis/4/");
    expect(kreisLandingPath(4, "/app")).toBe("/app/de/kreis/4/");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: FAIL, cannot find module `../src/lib/kreis/landing`

- [ ] **Step 3: Write minimal implementation**

Create `core/web/src/lib/kreis/landing.ts`:

```ts
function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function parseKreisKnr(
  segment: string | undefined,
  allowed: ReadonlySet<number>,
): number | null {
  if (segment === undefined || !/^[0-9]+$/.test(segment)) {
    return null;
  }
  if (segment.length > 1 && segment.startsWith("0")) {
    return null;
  }
  const n = Number(segment);
  if (!allowed.has(n)) {
    return null;
  }
  return n;
}

export function kreisLandingPath(knr: number, base: string): string {
  return `${prefix(base)}de/kreis/${knr}/`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/kreis/landing.ts core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
feat: parse Kreis landing numbers and paths

EOF
)"
```

---

### Task 2: Treffpunkt sample

**Files:**
- Modify: `core/web/src/lib/kreis/landing.ts`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: `JoinedEntity`, `QuartierDef`, `applyFilter`, `slugOf`, `indexById`
- Produces:
  - `treffpunktSampleRank(buildInstant: Date, knr: number, slug: string): number`
  - `selectKreisPlaces(input: { entities: JoinedEntity[]; byId: Map<string, JoinedEntity>; quartiere: QuartierDef[]; knr: number; now: Date; buildInstant: Date }): JoinedEntity[]`

- [ ] **Step 1: Write the failing test**

Append to `core/web/test/kreis-landing.test.ts`:

```ts
import { indexById } from "../src/lib/detail/related";
import type { QuartierDef } from "../src/lib/export/load-config";
import type { JoinedEntity } from "../src/lib/types";
import {
  selectKreisPlaces,
  treffpunktSampleRank,
} from "../src/lib/kreis/landing";

const quartiere: QuartierDef[] = [
  { name: "Hard", slug: "hard", kreis: 4 },
  { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
];

function place(slug: string, quartier = "Hard"): JoinedEntity {
  return {
    id: `tp_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "treffpunkt",
    slug,
    titel: { de: slug },
    quartier,
  } as JoinedEntity;
}

describe("selectKreisPlaces", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const publishA = new Date("2026-09-24T08:00:00.000Z");
  const publishB = new Date("2026-01-01T00:00:00.000Z");
  const slugs = ["a", "b", "c", "d", "e", "f", "g", "h"];

  function sample(buildInstant: Date, extra: JoinedEntity[] = []) {
    const entities = [...slugs.map((slug) => place(slug)), ...extra];
    return selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant,
    }).map((entity) => entity.slug);
  }

  it("ranks with FNV-1a and keeps at most six, stable for one publish", () => {
    const first = sample(publishA);
    const second = sample(publishA);
    expect(first).toEqual(["b", "c", "a", "f", "g", "d"]);
    expect(second).toEqual(first);
    expect(first).toEqual(
      [...slugs]
        .sort((left, right) => {
          const diff =
            treffpunktSampleRank(publishA, 4, left) -
            treffpunktSampleRank(publishA, 4, right);
          return diff !== 0 ? diff : left.localeCompare(right);
        })
        .slice(0, 6),
    );
  });

  it("can change with the next publish", () => {
    expect(sample(publishB)).toEqual(["h", "e", "d", "g", "f", "a"]);
  });

  it("returns every candidate when the Kreis has fewer than six", () => {
    const entities = [place("a"), place("b")];
    const picked = selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant: publishA,
    });
    expect(picked.map((entity) => entity.slug).sort()).toEqual(["a", "b"]);
  });

  it("ignores another Kreis even when entity.kreis is set", () => {
    const outsider = place("other", "Escher Wyss");
    (outsider as { kreis: number }).kreis = 4;
    expect(sample(publishA, [outsider])).not.toContain("other");
  });
});
```

Merge the new imports into the existing import block. Do not leave a second import of `../src/lib/kreis/landing`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: FAIL, `selectKreisPlaces` is not exported

- [ ] **Step 3: Write minimal implementation**

Add to `core/web/src/lib/kreis/landing.ts`:

```ts
import { slugOf } from "../detail/accessors";
import type { QuartierDef } from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";

export function treffpunktSampleRank(
  buildInstant: Date,
  knr: number,
  slug: string,
): number {
  const text = `${buildInstant.toISOString()}\n${knr}\n${slug}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function placeState(knr: number): FilterState {
  return {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function selectKreisPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  const hits = applyFilter(input.entities, placeState(input.knr), input.byId, {
    mount: "liste",
    now: input.now,
    quartiere: input.quartiere,
  });
  return [...hits]
    .sort((left, right) => {
      const diff =
        treffpunktSampleRank(input.buildInstant, input.knr, slugOf(left)) -
        treffpunktSampleRank(input.buildInstant, input.knr, slugOf(right));
      if (diff !== 0) {
        return diff;
      }
      return slugOf(left).localeCompare(slugOf(right));
    })
    .slice(0, 6);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/kreis/landing.ts core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
feat: rank a stable Treffpunkt sample per Kreis

EOF
)"
```

---

### Task 3: Activity floor of nine

**Files:**
- Modify: `core/web/src/lib/kreis/landing.ts`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: `applyFilter`, `agendaRows`, `partitionAgendaRows`, `windowFor`, `remainingWindow`, `AgendaRow`
- Produces:
  - `KreisActivityGroups = { todayKey: string; today: AgendaRow[]; laterDays: { dayKey: string; rows: AgendaRow[] }[] }`
  - `selectKreisActivities(input: { entities: JoinedEntity[]; byId: Map<string, JoinedEntity>; quartiere: QuartierDef[]; knr: number; now: Date }): KreisActivityGroups`

- [ ] **Step 1: Write the failing test**

Append. Reuse `quartiere`, `place`, and `indexById` from Task 2.

```ts
import { selectKreisActivities } from "../src/lib/kreis/landing";

function ak(
  slug: string,
  start: string,
  ende: string | null,
  quartier = "Hard",
): JoinedEntity {
  return {
    id: `ak_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "aktivitaet",
    slug,
    titel: { de: slug },
    start,
    ende,
    quartier,
  } as JoinedEntity;
}

describe("selectKreisActivities", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");

  function shown(entities: JoinedEntity[]) {
    return selectKreisActivities({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
    });
  }

  function slugs(groups: ReturnType<typeof shown>): string[] {
    return [
      ...groups.today.map((row) => row.entity.slug),
      ...groups.laterDays.flatMap((day) =>
        day.rows.map((row) => row.entity.slug),
      ),
    ];
  }

  it("drops an ended occurrence and keeps one still running and one later today", () => {
    const groups = shown([
      ak("ended", "2026-09-24T16:00:00+02:00", "2026-09-24T17:00:00+02:00"),
      ak("running", "2026-09-24T17:00:00+02:00", "2026-09-24T19:00:00+02:00"),
      ak("later", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
    ]);
    expect(slugs(groups)).toEqual(["running", "later"]);
    expect(groups.todayKey).toBe("2026-09-24");
    expect(groups.laterDays).toEqual([]);
  });

  it("keeps an overnight occurrence on today", () => {
    const groups = shown([
      ak("overnight", "2026-09-23T22:00:00+02:00", "2026-09-24T23:00:00+02:00"),
    ]);
    expect(groups.today.map((row) => row.dayKey)).toEqual(["2026-09-24"]);
    expect(slugs(groups)).toEqual(["overnight"]);
  });

  it("shows every remaining card today when that is already nine or more", () => {
    const entities = Array.from({ length: 12 }, (_, index) =>
      ak(
        `tod-${String(index).padStart(2, "0")}`,
        "2026-09-24T19:00:00+02:00",
        "2026-09-24T20:00:00+02:00",
      ),
    );
    entities.push(
      ak("fri", "2026-09-25T10:00:00+02:00", "2026-09-25T11:00:00+02:00"),
    );
    const groups = shown(entities);
    expect(groups.today).toHaveLength(12);
    expect(groups.laterDays).toEqual([]);
    expect(groups.today.every((row) => row.dayKey === "2026-09-24")).toBe(
      true,
    );
  });

  it("fills from the next day until nine when today has three", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      ak("tod-1", "2026-09-24T19:30:00+02:00", "2026-09-24T20:30:00+02:00"),
      ak("tod-2", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
      ...Array.from({ length: 8 }, (_, index) =>
        ak(
          `fri-${index}`,
          `2026-09-25T${String(8 + index).padStart(2, "0")}:00:00+02:00`,
          `2026-09-25T${String(9 + index).padStart(2, "0")}:00:00+02:00`,
        ),
      ),
    ];
    const groups = shown(entities);
    expect(groups.today.map((row) => row.entity.slug)).toEqual([
      "tod-0",
      "tod-1",
      "tod-2",
    ]);
    expect(groups.laterDays.map((day) => day.dayKey)).toEqual(["2026-09-25"]);
    expect(groups.laterDays[0]?.rows.map((row) => row.entity.slug)).toEqual([
      "fri-0",
      "fri-1",
      "fri-2",
      "fri-3",
      "fri-4",
      "fri-5",
    ]);
  });

  it("shows the whole window when fewer than nine remain", () => {
    const groups = shown([
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      ak("tod-1", "2026-09-24T19:30:00+02:00", "2026-09-24T20:30:00+02:00"),
      ak("tod-2", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
      ak("fri-0", "2026-09-25T10:00:00+02:00", "2026-09-25T11:00:00+02:00"),
    ]);
    expect(slugs(groups)).toEqual(["tod-0", "tod-1", "tod-2", "fri-0"]);
  });

  it("returns an empty list when the seven-day window has nothing left", () => {
    const groups = shown([
      ak("old", "2026-08-01T10:00:00+02:00", "2026-08-01T11:00:00+02:00"),
    ]);
    expect(groups.today).toEqual([]);
    expect(groups.laterDays).toEqual([]);
  });

  it("excludes an Aktivität whose Quartier is in another Kreis", () => {
    const groups = shown([
      ak(
        "elsewhere",
        "2026-09-24T19:00:00+02:00",
        "2026-09-24T20:00:00+02:00",
        "Escher Wyss",
      ),
    ]);
    expect(slugs(groups)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: FAIL, `selectKreisActivities` is not exported

- [ ] **Step 3: Write minimal implementation**

Add to `core/web/src/lib/kreis/landing.ts`:

```ts
import { type AgendaRow, agendaRows, partitionAgendaRows } from "../zeit/rows";
import { remainingWindow, windowFor } from "../zeit/windows";

const ZURICH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function zurichDayKey(instant: Date): string {
  return ZURICH_DAY.format(instant);
}

export type KreisActivityGroups = {
  todayKey: string;
  today: AgendaRow[];
  laterDays: { dayKey: string; rows: AgendaRow[] }[];
};

function activityState(knr: number): FilterState {
  return {
    typ: "aktivitaet",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function selectKreisActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
}): KreisActivityGroups {
  const filtered = applyFilter(
    input.entities,
    activityState(input.knr),
    input.byId,
    {
      mount: "agenda",
      now: input.now,
      cutPast: false,
      quartiere: input.quartiere,
    },
  );
  const cal = windowFor({ zeit: null, mount: "agenda", now: input.now });
  if (cal === null) {
    throw new Error("Agenda window required");
  }
  const remaining = remainingWindow(cal, input.now);
  const rows = partitionAgendaRows(
    agendaRows(filtered, cal),
    remaining,
    input.now,
    cal,
  ).remaining;
  const todayKey = zurichDayKey(input.now);
  const todayCount = rows.filter((row) => row.dayKey === todayKey).length;
  const take = Math.max(todayCount, Math.min(9, rows.length));
  const shown = rows.slice(0, take);
  const today = shown.filter((row) => row.dayKey === todayKey);
  const later = new Map<string, AgendaRow[]>();
  for (const row of shown) {
    if (row.dayKey === todayKey) {
      continue;
    }
    const group = later.get(row.dayKey);
    if (group === undefined) {
      later.set(row.dayKey, [row]);
    } else {
      group.push(row);
    }
  }
  return {
    todayKey,
    today,
    laterDays: [...later].map(([dayKey, dayRows]) => ({
      dayKey,
      rows: dayRows,
    })),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/kreis/landing.ts core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
feat: fill the Kreis agenda to nine cards inside the week

EOF
)"
```

---

### Task 4: Landing bundle, JSON-LD, sitemap locs

**Files:**
- Modify: `core/web/src/lib/kreis/landing.ts`
- Modify: `core/web/src/lib/detail/seo-files.ts`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: `selectKreisActivities`, `selectKreisPlaces`, `kreisLandingPath`, `effectiveQuartier`, `slugifyQuartier`, `kreisNumbers`, `canonicalUrl`, `entityPath`, `slugOf`, `buildSeoFiles`
- Produces:
  - `kreisActivityState(knr: number): FilterState`
  - `kreisPlaceState(knr: number): FilterState`
  - `kreisHeaderState(knr: number): FilterState`
  - `KreisLanding = { activities: KreisActivityGroups; places: JoinedEntity[]; indexable: boolean }`
  - `kreisLanding(input: { entities: JoinedEntity[]; quartiere: QuartierDef[]; knr: number; now: Date; buildInstant: Date }): KreisLanding`
  - `kreisLandingJsonLd(input: { knr: number; landing: KreisLanding; base: string; site: string | null }): Record<string, unknown> | null`
  - `kreisLandingLocs(entities: JoinedEntity[], base: string, site: string | null, quartiere: QuartierDef[]): string[]`

- [ ] **Step 1: Write the failing test**

Append:

```ts
import { agendaFilterPath } from "../src/lib/agenda/paths";
import { buildSeoFiles } from "../src/lib/detail/seo-files";
import { karteFilterPath } from "../src/lib/karte/paths";
import {
  kreisActivityState,
  kreisHeaderState,
  kreisLanding,
  kreisLandingJsonLd,
  kreisLandingLocs,
  kreisPlaceState,
} from "../src/lib/kreis/landing";

describe("kreis landing bundle", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const buildInstant = new Date("2026-09-24T08:00:00.000Z");

  it("points Alle anzeigen at Agenda and Karte for that Kreis", () => {
    expect(agendaFilterPath(kreisActivityState(4), "/")).toBe(
      "/de/agenda/aktivitaet/kreis/4/",
    );
    expect(karteFilterPath(kreisPlaceState(4), "/")).toBe(
      "/de/karte/treffpunkt/kreis/4/",
    );
    expect(kreisHeaderState(4)).toEqual({
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: null,
      page: 1,
    });
  });

  it("is indexable when a past Aktivität is the only member", () => {
    const entities = [
      ak("old", "2026-08-01T10:00:00+02:00", "2026-08-01T11:00:00+02:00"),
    ];
    const landing = kreisLanding({
      entities,
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(true);
    expect(landing.activities.today).toEqual([]);
    expect(kreisLandingJsonLd({
      knr: 4,
      landing,
      base: "/",
      site: "https://example.test",
    })).toBeNull();
  });

  it("lists shown cards in JSON-LD, activities first", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      place("park"),
    ];
    const landing = kreisLanding({
      entities,
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(true);
    const jsonLd = kreisLandingJsonLd({
      knr: 4,
      landing,
      base: "/",
      site: "https://example.test",
    });
    expect(jsonLd).toMatchObject({
      "@type": "CollectionPage",
      "@id": "https://example.test/de/kreis/4/",
      url: "https://example.test/de/kreis/4/",
      name: "Kreis 4",
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: 2,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            item: { "@id": "https://example.test/de/aktivitaet/tod-0/" },
          },
          {
            "@type": "ListItem",
            position: 2,
            item: { "@id": "https://example.test/de/treffpunkt/park/" },
          },
        ],
      },
    });
  });

  it("omits a Kreis with no Treffpunkt and no Aktivität from the sitemap", () => {
    const entities = [place("park"), place("other", "Escher Wyss")];
    expect(kreisLandingLocs(entities, "/", null, quartiere)).toEqual([
      "/de/kreis/4/",
      "/de/kreis/5/",
    ]);
    expect(kreisLandingLocs([place("park")], "/", null, quartiere)).toEqual([
      "/de/kreis/4/",
    ]);
    const files = buildSeoFiles({
      entities: [place("park")],
      base: "/",
      site: null,
      kategorien: [],
      quartiere,
      now,
    });
    const sitemap = files.get("sitemap.xml") ?? "";
    expect(sitemap).toContain("/de/kreis/4/</loc>");
    expect(sitemap).not.toContain("/de/kreis/5/");
  });

  it("is not indexable when the Kreis has neither type", () => {
    const landing = kreisLanding({
      entities: [],
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(false);
  });
});
```

`place("other", "Escher Wyss")` is a member of Kreis 5, so both locs appear in the first expectation. The `buildSeoFiles` case has only Kreis 4.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: FAIL, `kreisLanding` is not exported

- [ ] **Step 3: Write minimal implementation**

Add to `core/web/src/lib/kreis/landing.ts`. Export the state helpers that Task 2 and Task 3 already inlined as `placeState` / `activityState` — rename those private functions to the exported names and use them inside `selectKreisPlaces` and `selectKreisActivities`.

```ts
import { slugOf } from "../detail/accessors";
import { canonicalUrl, entityPath, type RoutedType } from "../detail/paths";
import { indexById } from "../detail/related";
import { kreisNumbers, type QuartierDef } from "../export/load-config";
import { slugifyQuartier } from "../export/slug";
import { effectiveQuartier } from "../geo/effective";

export function kreisActivityState(knr: number): FilterState {
  return {
    typ: "aktivitaet",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function kreisPlaceState(knr: number): FilterState {
  return {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function kreisHeaderState(knr: number): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

function kreisMembers(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  quartiere: QuartierDef[],
  knr: number,
): JoinedEntity[] {
  const slugs = new Set(
    quartiere.filter((quartier) => quartier.kreis === knr).map((quartier) => quartier.slug),
  );
  return entities.filter((entity) => {
    if (entity.entitaet !== "treffpunkt" && entity.entitaet !== "aktivitaet") {
      return false;
    }
    const name = effectiveQuartier(entity, byId);
    if (name === null) {
      return false;
    }
    return slugs.has(slugifyQuartier(name));
  });
}

export type KreisLanding = {
  activities: KreisActivityGroups;
  places: JoinedEntity[];
  indexable: boolean;
};

export function kreisLanding(input: {
  entities: JoinedEntity[];
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
  buildInstant: Date;
}): KreisLanding {
  const byId = indexById(input.entities);
  const activities = selectKreisActivities({ ...input, byId });
  const places = selectKreisPlaces({ ...input, byId });
  return {
    activities,
    places,
    indexable:
      kreisMembers(input.entities, byId, input.quartiere, input.knr).length >
      0,
  };
}

export function kreisLandingJsonLd(input: {
  knr: number;
  landing: KreisLanding;
  base: string;
  site: string | null;
}): Record<string, unknown> | null {
  const cards = [
    ...input.landing.activities.today.map((row) => row.entity),
    ...input.landing.activities.laterDays.flatMap((day) =>
      day.rows.map((row) => row.entity),
    ),
    ...input.landing.places,
  ];
  if (cards.length === 0) {
    return null;
  }
  const id = canonicalUrl(kreisLandingPath(input.knr, input.base), input.site);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": id,
    url: id,
    name: `Kreis ${input.knr}`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: cards.length,
      itemListElement: cards.map((entity, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@id": canonicalUrl(
            entityPath(entity.entitaet as RoutedType, slugOf(entity), input.base),
            input.site,
          ),
        },
      })),
    },
  };
}

export function kreisLandingLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  quartiere: QuartierDef[],
): string[] {
  const byId = indexById(entities);
  return kreisNumbers(quartiere)
    .filter((knr) => kreisMembers(entities, byId, quartiere, knr).length > 0)
    .map((knr) => canonicalUrl(kreisLandingPath(knr, base), site));
}
```

Replace the private `activityState` / `placeState` bodies with calls to `kreisActivityState` / `kreisPlaceState`.

In `core/web/src/lib/detail/seo-files.ts`, import `kreisLandingLocs` from `../kreis/landing` and insert it immediately after the `agendaLocs` spread:

```ts
...agendaLocs(entities, base, site, now),
...kreisLandingLocs(entities, base, site, quartiere),
```

Skip an import line that is already in the file.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing.test.ts test/agenda.test.ts`

Expected: PASS. `agenda.test.ts` builds a sitemap; it must still pass with the extra locs.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/kreis/landing.ts core/web/src/lib/detail/seo-files.ts core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
feat: publish Kreis landing locs and JSON-LD

EOF
)"
```

---

### Task 5: Optional JSON-LD in DetailHead

**Files:**
- Modify: `core/web/src/components/DetailHead.astro`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: `serializeJsonLd`
- Produces: `DetailHead` prop `jsonLd?: Record<string, unknown>`. When the prop is omitted, the component emits no `application/ld+json` script. Existing callers still pass `jsonLd`.

- [ ] **Step 1: Write the failing test**

Append:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = fileURLToPath(new URL("..", import.meta.url));

describe("DetailHead jsonLd", () => {
  it("emits the script only when jsonLd is passed", () => {
    const head = readFileSync(
      join(webRoot, "src/components/DetailHead.astro"),
      "utf8",
    );
    expect(head).toContain("jsonLd?: Record<string, unknown>");
    expect(head).toContain("jsonLd !== undefined &&");
    expect(head).toContain('type="application/ld+json"');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing.test.ts`

Expected: FAIL, the source does not contain `jsonLd?:`

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/components/DetailHead.astro`, change the prop and the script:

```astro
interface Props {
  title: string;
  description: string;
  canonical: string;
  jsonLd?: Record<string, unknown>;
  noindex?: boolean;
}

const { title, description, canonical, jsonLd, noindex = false } = Astro.props;
```

Wrap the existing script so it renders only when `jsonLd` is passed:

```astro
{
  jsonLd !== undefined && (
    <script
      type="application/ld+json"
      is:inline
      set:html={serializeJsonLd(jsonLd)}
    />
  )
}
```

Leave every other head tag as it is.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing.test.ts test/filter.test.ts`

Expected: PASS. The zero-hit noindex test still finds `noindex?: boolean` and `content="noindex"`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/DetailHead.astro core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
feat: omit JSON-LD when a page has no list

EOF
)"
```

---

### Task 6: SSR page

**Files:**
- Create: `core/web/src/components/KreisHighlight.astro`
- Create: `core/web/src/styles/kreis-landing.css`
- Create: `core/web/src/pages/de/kreis/[knr].astro`
- Test: `core/web/test/kreis-landing-ssr.test.ts`

**Interfaces:**
- Consumes: `parseKreisKnr`, `kreisLanding`, `kreisLandingJsonLd`, `kreisLandingPath`, `kreisActivityState`, `kreisPlaceState`, `kreisHeaderState`, `agendaFilterPath`, `karteFilterPath`, `DetailHead` with optional `jsonLd`
- Produces: `GET /de/kreis/{n}/` HTML. `KreisHighlight` accepts `kreis: number` and renders no element.

- [ ] **Step 1: Write the failing test**

Create `core/web/test/kreis-landing-ssr.test.ts`:

```ts
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  assertNoClientJs,
  build,
  clientDist,
  mini,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

let instanceDir = "";

describe("Kreis landing SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    instanceDir = mkdtempSync(join(tmpdir(), "chreisplus-kreis-"));
    cpSync(mini, instanceDir, { recursive: true });
    const geoPath = join(instanceDir, "geo", "quartiere.geojson");
    const geo = JSON.parse(readFileSync(geoPath, "utf8")) as {
      features: unknown[];
    };
    geo.features.push({
      type: "Feature",
      properties: { name: "Leer", kreis: 2 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [8.5, 47.3],
            [8.51, 47.3],
            [8.51, 47.31],
            [8.5, 47.31],
            [8.5, 47.3],
          ],
        ],
      },
    });
    writeFileSync(geoPath, `${JSON.stringify(geo)}\n`);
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

  it("renders Kreis 1 with both sections and the Kreis links", async () => {
    const response = await fetchSsr(origin, "/de/kreis/1/");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const html = await response.text();
    expect(html).toContain("<h1>Kreis 1</h1>");
    expect(html).toContain("<title>Kreis 1</title>");
    expect(html).toContain("Aktivitäten und Treffpunkte im Kreis 1.");
    expect(html).toContain("Das läuft heute im Kreis 1");
    expect(html).toContain("Warst du schon mal hier?");
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/1/"');
    expect(html).toContain('href="/de/karte/treffpunkt/kreis/1/"');
    expect(html).toContain("Alle anzeigen");
    expect(html).toContain("Stand: 01.09.2026, 10:30");
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain('type="application/ld+json"');
    expect(html).not.toContain("class=\"filter-bar\"");
    expect(html).not.toContain("abo-panel");
    const h2 = [...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map((match) =>
      match[1],
    );
    expect(h2).toEqual([
      "Das läuft heute im Kreis 1",
      "Warst du schon mal hier?",
    ]);
    assertNoClientJs(html);
    expect(existsSync(join(clientDist, "de/kreis/1/index.html"))).toBe(false);
  });

  it("noindexes a known Kreis with no members and omits JSON-LD", async () => {
    const response = await fetchSsr(origin, "/de/kreis/2/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('content="noindex"');
    expect(html).toContain("Keine Einträge.");
    expect(html).not.toContain('type="application/ld+json"');
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/2/"');
    expect(html).toContain('href="/de/karte/treffpunkt/kreis/2/"');
  });

  it("404s a leading zero and an unknown number", async () => {
    expect((await fetchSsr(origin, "/de/kreis/04/")).status).toBe(404);
    expect((await fetchSsr(origin, "/de/kreis/99/")).status).toBe(404);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/kreis-landing-ssr.test.ts`

Expected: FAIL. `/de/kreis/1/` is not 200 (the route does not exist yet). The build itself should succeed.

- [ ] **Step 3: Write minimal implementation**

Create `core/web/src/components/KreisHighlight.astro`:

```astro
---
interface Props {
  kreis: number;
}

const { kreis } = Astro.props;
void kreis;
---
```

Create `core/web/src/styles/kreis-landing.css`:

```css
.kreis-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-height: 2.75rem;
  margin-block-start: 1rem;
  padding: 0.55rem 1rem;
  background: var(--color-ink, #231f20);
  color: var(--color-paper, #fff);
  font-weight: 900;
  font-size: 0.875rem;
  line-height: 1.2;
  text-decoration: none;
  border-radius: 0;
}

.kreis-more:focus-visible {
  outline: 3px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}
```

Create `core/web/src/pages/de/kreis/[knr].astro`:

```astro
---
export const prerender = false;

import { agendaFilterPath } from "../../../lib/agenda/paths";
import { canonicalUrl } from "../../../lib/detail/paths";
import { parseSiteOrigin } from "../../../lib/detail/site";
import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../../../lib/export/load-config";
import { karteFilterPath } from "../../../lib/karte/paths";
import {
  kreisActivityState,
  kreisHeaderState,
  kreisLanding,
  kreisLandingJsonLd,
  kreisLandingPath,
  kreisPlaceState,
  parseKreisKnr,
} from "../../../lib/kreis/landing";
import { loadEntities } from "../../../lib/load-entities";
import { cardModel } from "../../../lib/liste/card";
import { resolveInstanceDir } from "../../../lib/paths";
import { loadTheme } from "../../../lib/theme/load-theme";
import { resolveBuildInstant } from "../../../lib/zeit/build-instant";
import { resolveNow } from "../../../lib/zeit/now";
import { dayHeadingInstant } from "../../../lib/zeit/rows";
import { formatAgendaPageStand } from "../../../lib/zeit/stand";
import { timeOverlayForOccurrence } from "../../../lib/liste/time-overlay";
import DetailHead from "../../../components/DetailHead.astro";
import EntryCard from "../../../components/EntryCard.astro";
import Header from "../../../components/Header.astro";
import KreisHighlight from "../../../components/KreisHighlight.astro";
import SiteFuss from "../../../components/SiteFuss.astro";
import ThemeStyles from "../../../components/ThemeStyles.astro";
import "../../../styles/kreis-landing.css";
import "../../../styles/liste.css";
import "../../../styles/theme.css";

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const quartiere = loadQuartiere(instanceDir);
const allowed = new Set(kreisNumbers(quartiere));
const knr = parseKreisKnr(Astro.params.knr, allowed);
if (knr === null) {
  return new Response(null, { status: 404, statusText: "Not Found" });
}

const entities = loadEntities(instanceDir);
const now = resolveNow();
const buildInstant = resolveBuildInstant();
const landing = kreisLanding({
  entities,
  quartiere,
  knr,
  now,
  buildInstant,
});
const activityState = kreisActivityState(knr);
const placeState = kreisPlaceState(knr);
const kategorien = loadKategorien(instanceDir);
const labelByKey = new Map(kategorien.map((kategorie) => [kategorie.key, kategorie.labelDe]));
const themeAssets = loadTheme(instanceDir).assets;
const base = import.meta.env.BASE_URL;
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const canonical = canonicalUrl(kreisLandingPath(knr, base), site);
const jsonLd = kreisLandingJsonLd({ knr, landing, base, site });
const stand = formatAgendaPageStand(buildInstant);
const dayFormatter = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});
const activityEmpty =
  landing.activities.today.length === 0 &&
  landing.activities.laterDays.length === 0;

Astro.response.headers.set("Cache-Control", "private, no-store");
void Astro.request.url;
---

<!doctype html>
<html lang="de">
  <head>
    <DetailHead
      title={`Kreis ${knr}`}
      description={`Aktivitäten und Treffpunkte im Kreis ${knr}.`}
      canonical={canonical}
      jsonLd={jsonLd === null ? undefined : jsonLd}
      noindex={!landing.indexable}
    />
    <ThemeStyles />
  </head>
  <body>
    <main class="page-shell page-shell--wide">
      <Header base={base} filterState={kreisHeaderState(knr)} />
      <h1>Kreis {knr}</h1>
      <p class="agenda-stand">
        <time datetime={stand.datetime}>{stand.visible}</time>
      </p>
      <KreisHighlight kreis={knr} />
      <section aria-labelledby="kreis-heute">
        <h2 id="kreis-heute">Das läuft heute im Kreis {knr}</h2>
        {
          landing.activities.today.length > 0 && (
            <ul class="eintrags-liste">
              {landing.activities.today.map((row) => (
                <EntryCard
                  model={cardModel(
                    row.entity,
                    entities,
                    labelByKey,
                    base,
                    activityState,
                    themeAssets,
                  )}
                  heading="h3"
                  timeOverlay={timeOverlayForOccurrence(row.occurrence)}
                />
              ))}
            </ul>
          )
        }
        {
          landing.activities.laterDays.map((day) => (
            <>
              <h3>
                <time datetime={day.dayKey}>
                  {dayFormatter.format(dayHeadingInstant(day.dayKey))}
                </time>
              </h3>
              <ul class="eintrags-liste">
                {day.rows.map((row) => (
                  <EntryCard
                    model={cardModel(
                      row.entity,
                      entities,
                      labelByKey,
                      base,
                      activityState,
                      themeAssets,
                    )}
                    heading="h3"
                    timeOverlay={timeOverlayForOccurrence(row.occurrence)}
                  />
                ))}
              </ul>
            </>
          ))
        }
        {activityEmpty && <p>Keine Einträge.</p>}
        <a class="kreis-more" href={agendaFilterPath(activityState, base)}>
          Alle anzeigen
        </a>
      </section>
      <section aria-labelledby="kreis-treffpunkte">
        <h2 id="kreis-treffpunkte">Warst du schon mal hier?</h2>
        {
          landing.places.length > 0 ? (
            <ul class="eintrags-liste">
              {landing.places.map((entity) => (
                <EntryCard
                  model={cardModel(
                    entity,
                    entities,
                    labelByKey,
                    base,
                    placeState,
                    themeAssets,
                  )}
                  heading="h3"
                />
              ))}
            </ul>
          ) : (
            <p>Keine Einträge.</p>
          )
        }
        <a class="kreis-more" href={karteFilterPath(placeState, base)}>
          Alle anzeigen
        </a>
      </section>
      <SiteFuss base={base} />
    </main>
  </body>
</html>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/kreis-landing-ssr.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/KreisHighlight.astro core/web/src/styles/kreis-landing.css core/web/src/pages/de/kreis/[knr].astro core/web/test/kreis-landing-ssr.test.ts
git commit -m "$(cat <<'EOF'
feat: add the Kreis landing page

EOF
)"
```

---

## Self-review notes

Spec §4–§8 and §11 are Tasks 1–6. The highlight slot is `KreisHighlight` in Task 6. Header filter state is `kreisHeaderState`, passed only on this page, so the Ort menu on other pages stays unchanged. Sitemap wiring is Task 4’s edit to `seo-files.ts`. `build-beispiel` counts detail locs with `/de/(treffpunkt|aktivitaet|ressource)/`, which does not match `/de/kreis/`.

Do not prerender this route. Do not add it to `filter-prerender`.
