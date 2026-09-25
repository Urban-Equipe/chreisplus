# Startseite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve the German start page at `/` and `/de/`, with a Kreis dropdown that opens `/de/kreis/{n}/`, city-wide activities and Treffpunkte, and move Diagnose to `/diagnostics/`.

**Architecture:** `lib/kreis/landing.ts` gains city selection beside the existing Kreis functions (`kreis: null` means every Quartier). `kreisQueryTarget` decides the redirect. Two thin SSR routes render one `StartSeite` component. The dropdown’s `change` handler is a same-origin module; without JavaScript the arrow button submits `GET ?kreis=`. Diagnose is the current `/de/` page moved to `/diagnostics/` and left static.

**Tech Stack:** Node `>=24`, Astro 7, TypeScript, Vitest. No new npm packages. Commands run from `core/web/` unless noted.

**Models:** Coding uses Cursor models only. Frontier models review and do not edit. See Model assignment.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-25-start-page-design.md`
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`
- Proof instance: `core/beispiel-stadt`
- Kreis matching stays Quartier expansion. Do not read stored `entity.kreis`
- The Kreis landing stays usable without JavaScript. Do not edit `pages/de/kreis/[knr].astro`
- `selectKreisActivities` and `selectKreisPlaces` keep their names and their current results
- Do not design highlight content. `StartHighlight` renders nothing
- Do not add a public header or footer link to Diagnose
- Do not drop `/de/` from Liste, Karte, Agenda, Kreis, or detail URLs
- Do not put a map, filter bar, Ansicht switch, week rail, “Vergangene anzeigen”, or Abo panel on the start page
- Do not change Liste, Karte, or Agenda behavior
- Do not edit `lib/detail/seo-files.ts`. Sitemap keeps `/de/` and does not gain `/` or `/diagnostics/`
- Canonical URL of both `/` and `/de/` is `{base}de/`
- Production CSP is `script-src 'self'` without `unsafe-inline`. The redirect script is a bundled module, not an inline script
- Visual work uses `/impeccable` inside the existing Quiet Seasonal Atlas (`DESIGN.md`). Do not open a new visual world and do not rewrite `DESIGN.md`
- Task 3 reads the Impeccable skill and `reference/craft-floor.md` before the first UI edit. Task 4 runs the detector, the browser check, and the Impeccable finish reviewer
- Do not run `concept-seed`. The spec already locked the composition
- Do not commit `core/web/dist/`, generated JSON, or `.cursor/`
- zsh: do not paste `# comments` on the same line as a command

## Model assignment

Dispatch every subagent with an explicit `model`. An omitted model inherits the session model and is a plan violation.

Cursor models write code, tests, commits, and Impeccable edits. They also apply review fixes.

| Role | Slug | Work |
|---|---|---|
| Mechanical implementer | `composer-2.5-fast` | Tasks 1 and 2, and fixes for those tasks |
| UI implementer | `cursor-grok-4.6-high` | Tasks 3 and 4, and fixes for those tasks |

Frontier models review only. They do not edit files, do not commit, and do not apply fixes.

| Role | Slug | Work |
|---|---|---|
| Task reviewer | `claude-opus-5-5-medium` | Spec and quality review after Tasks 1–4 |
| Finish and branch reviewer | `claude-opus-5-thinking-high` | Impeccable finish reviewer in Task 4, then the whole-branch review |

Do not dispatch `claude-fable-5-1-thinking-high`, `claude-opus-5-thinking-high`, `claude-opus-5-5-medium`, `gemini-3.8-flash-high`, `gpt-5.6-sol-medium`, or `grok-4.7-high-fast` to implement or fix. Do not dispatch `composer-2.5-fast` or `cursor-grok-4.6-high` to review.

If an implementer reports BLOCKED, re-dispatch only as far as `cursor-grok-4.6-high`. Do not escalate coding onto a frontier model.

---

## File map

| File | Responsibility |
|---|---|
| `core/web/src/lib/kreis/landing.ts` | City states, city selection, `startPath`, `cityLanding`, `cityLandingJsonLd`, `kreisQueryTarget` |
| `core/web/src/pages/diagnostics/index.astro` | Diagnose, moved unchanged |
| `core/web/src/components/StartHighlight.astro` | Empty slot, no props |
| `core/web/src/components/StartSeite.astro` | Shared start page |
| `core/web/src/pages/index.astro` | `/`, SSR, query redirect |
| `core/web/src/pages/de/index.astro` | `/de/`, SSR, query redirect |
| `core/web/src/scripts/start-kreis.ts` | `change` → `data-href` |
| `core/web/src/styles/start.css` | Hero select and arrow button |
| `core/web/test/kreis-landing.test.ts` | City selection and query target |
| `core/web/test/kreis-landing-ssr.test.ts` | Both URLs, redirect, Diagnose |

## Discard the uncommitted draft first

The working tree may contain an earlier start page that uses a row of Kreis links. That draft is not this plan. From the repo root, restore the tracked files and delete the untracked draft. Do not delete the spec or this plan.

```bash
git checkout -- \
  core/web/src/lib/kreis/landing.ts \
  core/web/src/pages/de/index.astro \
  core/web/test/build-beispiel.test.ts \
  core/web/test/build-diagnosis.test.ts \
  core/web/test/kreis-landing-ssr.test.ts \
  core/web/test/kreis-landing.test.ts \
  core/web/test/reference-layout.test.ts \
  core/web/test/theme-beispiel.test.ts
git clean -f -- \
  core/web/src/components/StartHighlight.astro \
  core/web/src/styles/start.css \
  core/web/src/pages/diagnostics
```

`git status --short` must not list those paths. `docs/superpowers/specs/2026-09-25-start-page-design.md` stays committed.

---

### Task 1: City selection and query target

**Files:**
- Modify: `core/web/src/lib/kreis/landing.ts`
- Test: `core/web/test/kreis-landing.test.ts`

**Interfaces:**
- Consumes: `parseKreisKnr`, `kreisLandingPath`, `treffpunktSampleRank`, `applyFilter`, `selectKreisActivities`, `selectKreisPlaces`
- Produces:
  - `startPath(base: string): string`
  - `cityActivityState(): FilterState`
  - `cityPlaceState(): FilterState`
  - `selectCityActivities(input: { entities: JoinedEntity[]; byId: Map<string, JoinedEntity>; quartiere: QuartierDef[]; now: Date }): KreisActivityGroups`
  - `selectCityPlaces(input: { entities: JoinedEntity[]; byId: Map<string, JoinedEntity>; quartiere: QuartierDef[]; now: Date; buildInstant: Date }): JoinedEntity[]`
  - `cityLanding(input: { entities: JoinedEntity[]; quartiere: QuartierDef[]; now: Date; buildInstant: Date }): { activities: KreisActivityGroups; places: JoinedEntity[] }`
  - `cityLandingJsonLd(input: { landing: CityLanding; base: string; site: string | null }): Record<string, unknown> | null`
  - `kreisQueryTarget(value: string | null, allowed: ReadonlySet<number>, base: string): string | null`
  - `treffpunktSampleRank(buildInstant: Date, scope: number | string, slug: string): number` (second argument widened; numeric callers stay valid)

**Dispatch:** Implementer `composer-2.5-fast`. Reviewer `claude-opus-5-5-medium`. Fixes `composer-2.5-fast`. This task does not run Impeccable.

- [ ] **Step 1: Write the failing test**

In `core/web/test/kreis-landing.test.ts`, add these names to the existing `../src/lib/kreis/landing` import: `cityActivityState`, `cityLanding`, `cityLandingJsonLd`, `cityPlaceState`, `kreisQueryTarget`, `selectCityActivities`, `selectCityPlaces`, `startPath`.

Insert this describe immediately before `const webRoot = fileURLToPath(...)`. `place` and `ak` are already in the file.

```ts
describe("city start", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const buildInstant = new Date("2026-09-24T08:00:00.000Z");

  it("points Alle anzeigen at the unfiltered Agenda and Karte", () => {
    expect(startPath("/")).toBe("/de/");
    expect(startPath("/app")).toBe("/app/de/");
    expect(agendaFilterPath(cityActivityState(), "/")).toBe(
      "/de/agenda/aktivitaet/",
    );
    expect(karteFilterPath(cityPlaceState(), "/")).toBe(
      "/de/karte/treffpunkt/",
    );
  });

  it("redirects only a known Kreis query", () => {
    const allowed = new Set([4]);
    expect(kreisQueryTarget("4", allowed, "/")).toBe("/de/kreis/4/");
    expect(kreisQueryTarget("4", allowed, "/app")).toBe("/app/de/kreis/4/");
    expect(kreisQueryTarget(null, allowed, "/")).toBeNull();
    expect(kreisQueryTarget("", allowed, "/")).toBeNull();
    expect(kreisQueryTarget("04", allowed, "/")).toBeNull();
    expect(kreisQueryTarget("99", allowed, "/")).toBeNull();
  });

  it("includes Aktivitäten from every Kreis", () => {
    const entities = [
      ak("hard", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00", "Hard"),
      ak(
        "wyss",
        "2026-09-24T19:30:00+02:00",
        "2026-09-24T20:30:00+02:00",
        "Escher Wyss",
      ),
    ];
    const groups = selectCityActivities({
      entities,
      byId: indexById(entities),
      quartiere,
      now,
    });
    expect([
      ...groups.today.map((row) => slugOf(row.entity)),
      ...groups.laterDays.flatMap((day) =>
        day.rows.map((row) => slugOf(row.entity)),
      ),
    ]).toEqual(["hard", "wyss"]);
  });

  it("samples Treffpunkte from the whole city, stable for one publish", () => {
    const entities = [
      place("hard-a"),
      place("hard-b"),
      place("wyss", "Escher Wyss"),
    ];
    const picked = () =>
      selectCityPlaces({
        entities,
        byId: indexById(entities),
        quartiere,
        now,
        buildInstant,
      }).map((entity) => entity.slug);
    const first = picked();
    expect(picked()).toEqual(first);
    expect(first).toContain("wyss");
    expect(first).toHaveLength(3);
  });

  it("lists shown city cards in JSON-LD and omits an empty page", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      place("park"),
      place("wyss", "Escher Wyss"),
    ];
    const landing = cityLanding({ entities, quartiere, now, buildInstant });
    expect(landing.places.map((entity) => entity.slug)).toContain("wyss");
    expect(
      cityLandingJsonLd({
        landing,
        base: "/",
        site: "https://example.test",
      }),
    ).toMatchObject({
      "@type": "CollectionPage",
      "@id": "https://example.test/de/",
      url: "https://example.test/de/",
      name: "Was läuft im",
    });
    expect(
      cityLandingJsonLd({
        landing: cityLanding({
          entities: [],
          quartiere,
          now,
          buildInstant,
        }),
        base: "/",
        site: "https://example.test",
      }),
    ).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/kreis-landing.test.ts`

Expected: FAIL. The new imports are not exported (`cityActivityState` or `SyntaxError` / missing export).

- [ ] **Step 3: Implement city selection**

In `treffpunktSampleRank`, rename the second parameter to `scope: number | string` and interpolate `scope` in the hash text. Existing numeric callers keep the same hash.

Add this helper next to the Kreis filter states, and use it from `kreisActivityState` and `kreisPlaceState` so those two functions still return the same objects:

```ts
function typedState(
  typ: "aktivitaet" | "treffpunkt",
  kreis: number | null,
): FilterState {
  return {
    typ,
    kategorien: [],
    quartier: null,
    kreis,
    zeit: null,
    page: 1,
  };
}

export function cityActivityState(): FilterState {
  return typedState("aktivitaet", null);
}

export function cityPlaceState(): FilterState {
  return typedState("treffpunkt", null);
}

export function startPath(base: string): string {
  return `${prefix(base)}de/`;
}

export function kreisQueryTarget(
  value: string | null,
  allowed: ReadonlySet<number>,
  base: string,
): string | null {
  if (value === null) {
    return null;
  }
  const knr = parseKreisKnr(value, allowed);
  if (knr === null) {
    return null;
  }
  return kreisLandingPath(knr, base);
}
```

`prefix` already exists in this file.

Extract the bodies of `selectKreisPlaces` and `selectKreisActivities` into unexported `selectPlaces` and `selectActivities`. Copy each body unchanged, then make only these substitutions:

- `selectPlaces` takes `kreis: number | null` and `scope: number | string` in addition to the current `selectKreisPlaces` fields except `knr`.
- Replace `kreisPlaceState(input.knr)` with `typedState("treffpunkt", input.kreis)`.
- Replace both `treffpunktSampleRank(input.buildInstant, input.knr, slugOf(...))` calls with `treffpunktSampleRank(input.buildInstant, input.scope, slugOf(...))`.
- `selectActivities` takes `kreis: number | null` instead of `knr`.
- Replace `kreisActivityState(input.knr)` with `typedState("aktivitaet", input.kreis)`.
- Leave the Agenda window, `cutPast: false`, and the today-floor of nine as they are.

`selectKreisPlaces` becomes `return selectPlaces({ ...input, kreis: input.knr, scope: input.knr })`. `selectKreisActivities` becomes `return selectActivities({ ...input, kreis: input.knr })`.

```ts
export function selectCityPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  return selectPlaces({ ...input, kreis: null, scope: "stadt" });
}

export function selectCityActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  now: Date;
}): KreisActivityGroups {
  return selectActivities({ ...input, kreis: null });
}
```

`selectPlaces` must call `applyFilter` with `typedState("treffpunkt", input.kreis)`. `selectActivities` must call `applyFilter` with `typedState("aktivitaet", input.kreis)` and the same Agenda pipeline the Kreis function uses today (`mount: "agenda"`, `cutPast: false`, `partitionAgendaRows(...).remaining`, today-floor of nine).

Add `CityLanding`, `cityLanding`, and `cityLandingJsonLd`. Build JSON-LD through the same card list the Kreis helper uses (activities, then places). Name is `Was läuft im`. Path is `startPath(input.base)`. Return `null` when that list is empty. Do not add an `indexable` field.

Do not change `kreisLanding`, `kreisLandingJsonLd`, or `kreisLandingLocs`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- test/kreis-landing.test.ts`

Expected: PASS, including the existing Kreis describes.

- [ ] **Step 5: Commit**

```bash
npx biome check --write src/lib/kreis/landing.ts test/kreis-landing.test.ts
git add core/web/src/lib/kreis/landing.ts core/web/test/kreis-landing.test.ts
git commit -m "$(cat <<'EOF'
Add city-wide selection beside the Kreis landing rules.

EOF
)"
```

Run `git add` from the repo root. `npx biome` runs in `core/web/`.

---

### Task 2: Move Diagnose to `/diagnostics/`

**Files:**
- Create: `core/web/src/pages/diagnostics/index.astro`
- Modify: `core/web/test/reference-layout.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/theme-beispiel.test.ts`
- Modify: `core/web/test/build-beispiel.test.ts`

**Interfaces:**
- Consumes: the current `pages/de/index.astro` Diagnose page (still in place after this task)
- Produces: static `/diagnostics/` with the same Diagnose HTML. `/de/` is still Diagnose until Task 3.

**Dispatch:** Implementer `composer-2.5-fast`. Reviewer `claude-opus-5-5-medium`. Fixes `composer-2.5-fast`. This task does not run Impeccable. Diagnose markup stays as copied.

- [ ] **Step 1: Write the failing test**

In `core/web/test/reference-layout.test.ts`, add this entry to `DIAGNOSE_CSS_IMPORTERS` and keep the existing `pages/de/index.astro` entry:

```ts
  {
    path: "pages/diagnostics/index.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
```

In these three tests, change the Diagnose HTML path from `de/index.html` to `diagnostics/index.html`:

- `core/web/test/build-diagnosis.test.ts` — `join(clientDist, "de", "index.html")` becomes `join(clientDist, "diagnostics", "index.html")`. Rename the test to `writes /diagnostics/ HTML for the mini-instance`.
- `core/web/test/theme-beispiel.test.ts` — `join(clientDist, "de/index.html")` becomes `join(clientDist, "diagnostics/index.html")`.
- `core/web/test/build-beispiel.test.ts` — `join(clientDist, "de", "index.html")` becomes `join(clientDist, "diagnostics", "index.html")`.

Leave every other `de/.../index.html` path alone.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/reference-layout.test.ts`

Expected: FAIL. The diagnose-css importer list includes `pages/diagnostics/index.astro`, and the glob of Astro files does not.

- [ ] **Step 3: Copy the Diagnose page**

From `core/web/`:

```bash
mkdir -p src/pages/diagnostics
cp src/pages/de/index.astro src/pages/diagnostics/index.astro
```

Do not edit the copied file. `pages/diagnostics/index.astro` is the same depth as `pages/de/index.astro`, so the existing `../../` imports stay valid. Do not change `pages/de/index.astro` in this task.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- test/reference-layout.test.ts test/build-diagnosis.test.ts test/theme-beispiel.test.ts`

Expected: PASS. `build-beispiel.test.ts` is skipped unless `CHREISPLUS_BEISPIEL_BUILD` is set; the path change is still required for that job.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/pages/diagnostics/index.astro \
  core/web/test/reference-layout.test.ts \
  core/web/test/build-diagnosis.test.ts \
  core/web/test/theme-beispiel.test.ts \
  core/web/test/build-beispiel.test.ts
git commit -m "$(cat <<'EOF'
Publish Diagnose at /diagnostics/ beside the current home page.

EOF
)"
```

---

### Task 3: Start page routes

**Files:**
- Create: `core/web/src/components/StartHighlight.astro`
- Create: `core/web/src/components/StartSeite.astro`
- Create: `core/web/src/scripts/start-kreis.ts`
- Create: `core/web/src/styles/start.css`
- Modify: `core/web/src/pages/index.astro`
- Modify: `core/web/src/pages/de/index.astro`
- Modify: `core/web/test/kreis-landing-ssr.test.ts`
- Modify: `core/web/test/reference-layout.test.ts`

**Interfaces:**
- Consumes: `startPath`, `cityLanding`, `cityLandingJsonLd`, `cityActivityState`, `cityPlaceState`, `kreisQueryTarget`, `kreisLandingPath`, `kreisNumbers`, `parseKreisKnr` (via `kreisQueryTarget`), `NavArrow`, `EntryCard`, `DetailHead`, `formatAgendaPageStand`
- Produces: `GET /` and `GET /de/` render the start page; `?kreis={n}` returns 302; `GET /diagnostics/` still renders Diagnose

**Dispatch:** Implementer `cursor-grok-4.6-high`. Reviewer `claude-opus-5-5-medium`. Fixes `cursor-grok-4.6-high`. The implementer follows `/impeccable` before editing UI. The reviewer does not edit.

- [ ] **Step 1: Write the failing test**

In `core/web/test/reference-layout.test.ts`:

- Remove the `pages/de/index.astro` entry from `DIAGNOSE_CSS_IMPORTERS`.
- Replace `expect(read("pages/de/index.astro")).toContain("<Header base={base} activeType={null}")` with `expect(read("components/StartSeite.astro")).toContain("<Header base={base} activeType={null}")`.

Append this test inside the existing `describe("Kreis landing SSR", ...)` in `core/web/test/kreis-landing-ssr.test.ts`. `origin`, `fetchSsr`, `clientDist`, `existsSync`, `join`, and `assertNoClientJs` are already in that file. Add `stripUmamiScripts` to the `build-harness` import.

```ts
  it("renders the city start page at / and /de/ and keeps Diagnose at /diagnostics/", async () => {
    for (const pathname of ["/", "/de/"]) {
      const response = await fetchSsr(origin, pathname);
      expect(response.status, pathname).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const html = await response.text();
      expect(html).toContain('<h1 id="start-was">Was läuft im</h1>');
      expect(html).toContain("<title>Was läuft im</title>");
      expect(html).toContain("Aktivitäten und Treffpunkte.");
      expect(html).toContain('<link rel="canonical" href="/de/">');
      expect(html).toContain(">Kreis wählen<");
      expect(html).toContain('value="1"');
      expect(html).toContain('data-href="/de/kreis/1/"');
      expect(html).toContain(">Kreis 1<");
      expect(html).toContain('value="2"');
      expect(html).toContain('data-href="/de/kreis/2/"');
      expect(html).toContain('aria-label="Weiter"');
      expect(html).toContain('class="site-header__arrow"');
      expect(html).toContain('<form class="start-form" method="get">');
      expect(stripUmamiScripts(html)).toMatch(
        /<script\b[^>]*\bsrc="\/[^"]+"[^>]*>\s*<\/script>/,
      );
      const h2 = [...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map(
        (match) => match[1],
      );
      expect(h2).toEqual(["Das läuft heute", "Warst du schon mal hier?"]);
      expect(html).toContain('href="/de/agenda/aktivitaet/"');
      expect(html).toContain('href="/de/karte/treffpunkt/"');
      expect(html).not.toContain("/de/agenda/aktivitaet/kreis/");
      expect(html).not.toContain("/de/karte/treffpunkt/kreis/");
      expect(html).not.toContain('class="filter-bar"');
      expect(html).not.toContain("abo-panel");
      const scripts = [
        ...stripUmamiScripts(html).matchAll(
          /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
        ),
      ];
      for (const match of scripts) {
        const attrs = match[1] ?? "";
        if (/application\/ld\+json/.test(attrs)) {
          continue;
        }
        expect(attrs, pathname).toMatch(/\bsrc="\/[^"]+"/);
        expect((match[2] ?? "").trim(), pathname).toBe("");
      }
    }

    const known = await fetchSsr(origin, "/?kreis=1", { redirect: "manual" });
    expect(known.status).toBe(302);
    expect(known.headers.get("cache-control")).toBe("private, no-store");
    expect(known.headers.get("location")).toMatch(/\/de\/kreis\/1\/$/);
    const knownDe = await fetchSsr(origin, "/de/?kreis=1", {
      redirect: "manual",
    });
    expect(knownDe.status).toBe(302);
    expect(knownDe.headers.get("location")).toMatch(/\/de\/kreis\/1\/$/);

    const bad = await fetchSsr(origin, "/?kreis=04", { redirect: "manual" });
    expect(bad.status).toBe(200);
    expect(await bad.text()).toContain("Was läuft im");
    const unknown = await fetchSsr(origin, "/?kreis=99", {
      redirect: "manual",
    });
    expect(unknown.status).toBe(200);

    const diagnosis = await fetchSsr(origin, "/diagnostics/");
    expect(diagnosis.status).toBe(200);
    const diagnosisHtml = await diagnosis.text();
    expect(diagnosisHtml).toContain("<h1>Diagnose</h1>");
    expect(diagnosisHtml).toContain("Einträge je Entität");

    expect(existsSync(join(clientDist, "de/index.html"))).toBe(false);
    expect(existsSync(join(clientDist, "index.html"))).toBe(false);
  });
```

Do not call `assertNoClientJs(html)` on the start page. That helper rejects every module script. The script loop is the client-script check. `assertNoClientJs` stays imported because the existing Kreis tests in this file use it.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/kreis-landing-ssr.test.ts test/reference-layout.test.ts`

Expected: FAIL. `/` is still the static redirect document (or `/de/` is still Diagnose), and `StartSeite.astro` does not exist.

- [ ] **Step 3: Read Impeccable, then implement the page**

Read `/Users/lars/.cursor/skills/impeccable/SKILL.md`, then `reference/craft-floor.md` in that skill. Run `node /Users/lars/.cursor/skills/impeccable/scripts/context.mjs --target /de` from the repo root if this session has not already. Do not run `concept-seed`. Do not rewrite `DESIGN.md`. The spec’s copy, order, and redirects stay as written below. Craft-floor and `DESIGN.md` govern spacing, focus, and type while you write `start.css` and `StartSeite.astro`.

Create `core/web/src/components/StartHighlight.astro`:

```astro
---
/** Highlighted content slot. This slice renders nothing. */
---
```

Create `core/web/src/scripts/start-kreis.ts`:

```ts
const select = document.querySelector("#start-kreis");
if (select instanceof HTMLSelectElement) {
  select.addEventListener("change", () => {
    const href = select.selectedOptions[0]?.dataset.href;
    if (href) {
      location.href = href;
    }
  });
}
```

Create `core/web/src/styles/start.css`:

```css
.start-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
  margin-block-end: 1.5rem;
}

.start-hero h1 {
  margin: 0;
  font-size: 1.125rem;
  line-height: 0.95;
  text-wrap: balance;
}

.start-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.start-select {
  appearance: none;
  background: var(--color-paper, #fff);
  border: 2px solid var(--color-ink, #231f20);
  border-radius: 0;
  box-sizing: border-box;
  color: var(--color-ink, #231f20);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 900;
  line-height: 1.2;
  min-height: 2.75rem;
  padding: 0.35rem 0.7rem;
}

.start-go {
  align-items: center;
  background: var(--color-ink, #231f20);
  border: 0;
  border-radius: 0;
  box-sizing: border-box;
  color: var(--color-paper, #fff);
  display: inline-flex;
  justify-content: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
  padding: 0.55rem 1rem;
}

.start-select:focus-visible,
.start-go:focus-visible {
  outline: 3px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}

.start-page > section {
  border-block-start: 1px solid
    color-mix(in srgb, var(--color-ink, #231f20) 22%, transparent);
  margin-block-start: 2rem;
  padding-block-start: 1.5rem;
}

.start-page > section h2 {
  margin-block: 0 0.75rem;
}

.start-page > section h3 {
  margin-block: 1.5rem 0.5rem;
}

.start-page ::selection {
  background: var(--color-ink, #231f20);
  color: var(--color-paper, #fff);
}
```

Create `core/web/src/components/StartSeite.astro`. Copy the activity and Treffpunkt card loops from `pages/de/kreis/[knr].astro`, with the substitutions below. Do not edit the Kreis page.

```astro
---
import DetailHead from "./DetailHead.astro";
import EntryCard from "./EntryCard.astro";
import Header from "./Header.astro";
import NavArrow from "./NavArrow.astro";
import SiteFuss from "./SiteFuss.astro";
import StartHighlight from "./StartHighlight.astro";
import ThemeStyles from "./ThemeStyles.astro";
import { agendaFilterPath } from "../lib/agenda/paths";
import { canonicalUrl } from "../lib/detail/paths";
import { parseSiteOrigin } from "../lib/detail/site";
import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../lib/export/load-config";
import { karteFilterPath } from "../lib/karte/paths";
import {
  cityActivityState,
  cityLanding,
  cityLandingJsonLd,
  cityPlaceState,
  kreisLandingPath,
  startPath,
} from "../lib/kreis/landing";
import { cardModel } from "../lib/liste/card";
import { timeOverlayForOccurrence } from "../lib/liste/time-overlay";
import { loadEntities } from "../lib/load-entities";
import { resolveInstanceDir } from "../lib/paths";
import { loadTheme } from "../lib/theme/load-theme";
import { resolveBuildInstant } from "../lib/zeit/build-instant";
import { resolveNow } from "../lib/zeit/now";
import { dayHeadingInstant } from "../lib/zeit/rows";
import { formatAgendaPageStand } from "../lib/zeit/stand";
import "../styles/kreis-landing.css";
import "../styles/liste.css";
import "../styles/start.css";
import "../styles/theme.css";

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const quartiere = loadQuartiere(instanceDir);
const entities = loadEntities(instanceDir);
const now = resolveNow();
const buildInstant = resolveBuildInstant();
const landing = cityLanding({ entities, quartiere, now, buildInstant });
const activityState = cityActivityState();
const placeState = cityPlaceState();
const kategorien = loadKategorien(instanceDir);
const labelByKey = new Map(
  kategorien.map((kategorie) => [kategorie.key, kategorie.labelDe]),
);
const themeAssets = loadTheme(instanceDir).assets;
const base = import.meta.env.BASE_URL;
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const canonical = canonicalUrl(startPath(base), site);
const jsonLd = cityLandingJsonLd({ landing, base, site });
const stand = formatAgendaPageStand(buildInstant);
const kreise = kreisNumbers(quartiere);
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
      title="Was läuft im"
      description="Aktivitäten und Treffpunkte."
      canonical={canonical}
      jsonLd={jsonLd === null ? undefined : jsonLd}
    />
    <ThemeStyles />
  </head>
  <body>
    <main class="page-shell page-shell--wide start-page">
      <Header base={base} activeType={null} />
      <div class="start-hero">
        <h1 id="start-was">Was läuft im</h1>
        <form class="start-form" method="get">
          <select
            id="start-kreis"
            class="start-select"
            name="kreis"
            aria-labelledby="start-was"
          >
            <option value="" selected>Kreis wählen</option>
            {
              kreise.map((knr) => (
                <option value={String(knr)} data-href={kreisLandingPath(knr, base)}>
                  Kreis {knr}
                </option>
              ))
            }
          </select>
          <button class="start-go" type="submit" aria-label="Weiter">
            <NavArrow />
          </button>
        </form>
      </div>
      <p class="agenda-stand">
        <time datetime={stand.datetime}>{stand.visible}</time>
      </p>
      <StartHighlight />
      <section aria-labelledby="stadt-heute">
        <h2 id="stadt-heute">Das läuft heute</h2>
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
      <section aria-labelledby="stadt-treffpunkte">
        <h2 id="stadt-treffpunkte">Warst du schon mal hier?</h2>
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
    <script src="../scripts/start-kreis.ts"></script>
  </body>
</html>
```

Replace `core/web/src/pages/index.astro` with:

```astro
---
export const prerender = false;

import StartSeite from "../components/StartSeite.astro";
import { kreisNumbers, loadQuartiere } from "../lib/export/load-config";
import { kreisQueryTarget } from "../lib/kreis/landing";
import { resolveInstanceDir } from "../lib/paths";

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const allowed = new Set(kreisNumbers(loadQuartiere(instanceDir)));
const target = kreisQueryTarget(
  Astro.url.searchParams.get("kreis"),
  allowed,
  import.meta.env.BASE_URL,
);
if (target !== null) {
  Astro.response.headers.set("Cache-Control", "private, no-store");
  return Astro.redirect(target, 302);
}
---

<StartSeite />
```

Replace `core/web/src/pages/de/index.astro` with the same frontmatter and `<StartSeite />`, but import `StartSeite` from `../../components/StartSeite.astro` and the three `../lib` imports from `../../lib/...`.

The form has no `action`, so a submit on `/` requests `/?kreis={n}` and a submit on `/de/` requests `/de/?kreis={n}`. Both pages redirect with `kreisQueryTarget`.

Do not add Diagnose to the header or footer. Do not edit `seo-files.ts`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- test/kreis-landing-ssr.test.ts test/reference-layout.test.ts test/kreis-landing.test.ts`

Expected: PASS.

Then run the full web suite:

Run: `npm test`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx biome check --write \
  src/components/StartHighlight.astro \
  src/components/StartSeite.astro \
  src/scripts/start-kreis.ts \
  src/styles/start.css \
  src/pages/index.astro \
  src/pages/de/index.astro \
  test/kreis-landing-ssr.test.ts \
  test/reference-layout.test.ts
git add core/web/src/components/StartHighlight.astro \
  core/web/src/components/StartSeite.astro \
  core/web/src/scripts/start-kreis.ts \
  core/web/src/styles/start.css \
  core/web/src/pages/index.astro \
  core/web/src/pages/de/index.astro \
  core/web/test/kreis-landing-ssr.test.ts \
  core/web/test/reference-layout.test.ts
git commit -m "$(cat <<'EOF'
Open the city start page at / and /de/.

EOF
)"
```

---

### Task 4: Impeccable inspect and finish review

**Files:**
- Modify: `core/web/src/components/StartSeite.astro`
- Modify: `core/web/src/styles/start.css`

**Interfaces:**
- Consumes: the page from Task 3, `DESIGN.md`, and `/impeccable`
- Produces: the same behavior and copy, after one detector pass and one finish review. No new sections and no highlight content

**Dispatch:** Implementer `cursor-grok-4.6-high` captures screenshots, runs the detector, and applies the fix batch. Finish reviewer is the shipped `impeccable-finish-reviewer` subagent on `claude-opus-5-thinking-high`. That reviewer does not edit. Task reviewer `claude-opus-5-5-medium` reviews the fix commit and does not edit. Fixes stay on `cursor-grok-4.6-high`.

- [ ] **Step 1: Capture desktop and mobile**

The Cursor implementer starts Astro from `core/web/` with `CHREISPLUS_INSTANCE` pointed at `instance-zuerich` on a free port. Confirm in the browser, then save one full-page screenshot at about 1440px and one at about 390px under `.impeccable/review/desktop.png` and `.impeccable/review/mobile.png`:

- `/` shows “Was läuft im”, every configured Kreis in the select, and the arrow button. There is no redirect link to press.
- Choosing a Kreis opens `/de/kreis/{n}/`.
- “Alle anzeigen” opens `/de/agenda/aktivitaet/` and `/de/karte/treffpunkt/`.
- `/diagnostics/` still shows Diagnose.
- On the narrow width the card grid is one column and the select and button remain usable.

- [ ] **Step 2: Run the detector once**

The same Cursor implementer runs:

`node /Users/lars/.cursor/skills/impeccable/scripts/detect.mjs --json core/web/src/components/StartSeite.astro core/web/src/styles/start.css core/web/src/pages/index.astro core/web/src/pages/de/index.astro`

Fix only mechanical findings that do not change the spec’s copy, order, or redirects. Do not add a second type family, a drop shadow, or a foreign-host asset. Do not run the detector a second time.

- [ ] **Step 3: Finish review on a frontier model**

Dispatch `impeccable-finish-reviewer` with `model: claude-opus-5-thinking-high`. Give it the original request, the spec path, the screenshot paths, the direction in `.impeccable/surfaces/route-de.md` if that brief exists, the detector JSON, and `reference/craft-floor.md`. It returns a disposition and does not edit files.

- `ship`: nothing to change.
- `fix`: the Cursor implementer applies that list in one batch, re-runs `npm test -- test/kreis-landing-ssr.test.ts test/reference-layout.test.ts`, recaptures the same two screenshots, and sends them back to the same reviewer for a verdict. One fix batch. Do not open a second hunt.
- `recapture`: recapture the named shots, then review again.
- `rebuild`: tell the user and stop. Do not rebuild inside this task.

Do not spawn `impeccable-documenter`. This page extends the existing atlas, and `DESIGN.md` stays as it is.

- [ ] **Step 4: Re-run the start-page tests**

Run: `npm test -- test/kreis-landing-ssr.test.ts test/reference-layout.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit only if this task changed files**

```bash
git add core/web/src/components/StartSeite.astro core/web/src/styles/start.css
git commit -m "$(cat <<'EOF'
Align the start page hero with the atlas controls.

EOF
)"
```

If the detector and the finish review pass with no edits, do not create an empty commit.

After Task 4, the whole-branch review uses `superpowers:requesting-code-review` on `claude-opus-5-thinking-high`. That reviewer does not edit.

---

## Spec coverage

| Spec | Task |
|---|---|
| §4.1 `/` and `/de/` SSR, 200, 302, `private, no-store` | Task 3 |
| §4.2 Canonical `/de/`, sitemap unchanged | Task 3 (no `seo-files.ts` edit; canonical assertion) |
| §4.3 Diagnose at `/diagnostics/` | Task 2, still true after Task 3 |
| §5 page order, header, stand, empty highlight | Task 3 |
| §5.1 select, placeholder, `data-href`, arrow button, module script | Task 3 |
| §5.2 and §5.3 city cards and Alle anzeigen | Task 1 paths, Task 3 render |
| §6 query rules | Task 1 `kreisQueryTarget`, Task 3 HTTP |
| §7 selection, scope `stadt`, JSON-LD | Task 1 |
| §10 acceptance | Tasks 1–3 |
| §11 non-goals | Global Constraints |
| `/impeccable` before UI edits | Task 3, Step 3 |
| `/impeccable` detector, browser, finish review | Task 4 |
| Cursor models code; frontier models review | Model assignment |
