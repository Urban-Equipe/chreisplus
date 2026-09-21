# Treffpunkte Untimed Chrome Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On typed Treffpunkte Liste/Karte, hide Agenda and time chips, keep `zeit` in the URL so Aktivitäten round-trips, and do not apply that facet to Treffpunkte hits or titles.

**Architecture:** One `state.typ === "treffpunkt"` gate. `applyFilter` skips the calendar window on Liste/Karte (Agenda mount unchanged). `filterHeading` / `filterMetaDescription` omit the zeit suffix. `AnsichtNav` drops Agenda unless the current mount is already Agenda. `FilterBar` omits `.filter-bar__zeit`. Header parse/serialize stay as they are.

**Tech Stack:** TypeScript, Astro components, Vitest (`core/web`), existing filter path helpers. No new dependencies.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-21-treffpunkt-untimed-chrome-design.md`
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`
- Proof instance for CI remains `core/beispiel-stadt`
- Browse stays usable without JavaScript. No `client:` islands
- Do not change path grammar, Header type-switch, sitemaps, Abo, Ressourcen, mixed type, Agenda mount hit rules, or Treffpunkt detail mini-agenda
- Do not redirect or 404 `/de/agenda/treffpunkt/…` or `…/treffpunkt/zeit/…`
- Do not stage `.superpowers/`, `graphify-out/`, generated instance data, or unrelated dirty files
- Isolated worktree is created at execution time via `superpowers:using-git-worktrees`

## File Map

### Modified files

- `core/web/src/lib/filter/apply.ts` — skip calendar window when typ is Treffpunkte and mount is not agenda
- `core/web/test/filter.test.ts` — `applyFilter` + heading assertions
- `core/web/src/lib/filter/heading.ts` — omit zeit suffix for Treffpunkte
- `core/web/src/components/AnsichtNav.astro` — omit Agenda unless current is agenda
- `core/web/src/components/FilterBar.astro` — omit time chips when typ is Treffpunkte
- `core/web/test/filter-bar.test.ts` — source gates
- `core/web/src/components/ListeSeite.astro` — no-store not driven by dormant zeit
- `core/web/src/components/KarteSeite.astro` — same
- `core/web/test/build-diagnosis.test.ts` — Treffpunkte HTML has no time chips / Agenda Ansicht; dormant-zeit round-trip via SSR

---

### Task 1: Skip Zeit window for typed Treffpunkte on Liste/Karte

**Files:**
- Modify: `core/web/src/lib/filter/apply.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `applyFilter(entities, state, byId, options?: { mount, now, cutPast? })`, existing `windowFor` / `remainingWindow`
- Produces: when `state.typ === "treffpunkt"` and mount is `liste`, `karte`, or omitted, calendar window is not applied; `mount: "agenda"` still drops Treffpunkte

- [ ] **Step 1: Write the failing test**

In `core/web/test/filter.test.ts`, inside `describe("applyFilter")` after `it("with zeit drops treffpunkt and keeps overlapping aktivitaet")`, add:

```ts
  it("typed Treffpunkte on Liste/Karte keep places when zeit is set", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    const today = entity({
      id: "ak_today",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
    });
    const entities = [park, parkWithQ, today];
    const byId = indexById(entities);
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      zeit: "heute",
      page: 1,
    };
    expect(
      applyFilter(entities, state, byId, { mount: "liste", now }).map(
        (e) => e.id,
      ),
    ).toEqual(["tp_park", "tp_q"]);
    expect(
      applyFilter(entities, state, byId, { mount: "karte", now }).map(
        (e) => e.id,
      ),
    ).toEqual(["tp_park", "tp_q"]);
    expect(applyFilter(entities, state, byId).map((e) => e.id)).toEqual([
      "tp_park",
      "tp_q",
    ]);
    expect(
      applyFilter(entities, state, byId, { mount: "agenda", now }).map(
        (e) => e.id,
      ),
    ).toEqual([]);
    expect(
      applyFilter(
        entities,
        { ...state, kategorien: ["meet"] },
        byId,
        { mount: "liste", now },
      ).map((e) => e.id),
    ).toEqual(["tp_park"]);
  });
```

Do not change `it("with zeit drops treffpunkt and keeps overlapping aktivitaet")` — mixed + `zeit` must still drop the park.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd core/web && npx vitest run test/filter.test.ts -t "typed Treffpunkte on Liste/Karte keep places" -v
```

Expected: FAIL — hits are `[]` because `zeit: "heute"` still drops `entitaet !== "aktivitaet"`.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/filter/apply.ts`, compute the calendar window only when the type is not a dormant Treffpunkte browse:

```ts
  const mount = options?.mount ?? "liste";
  const skipZeit = state.typ === "treffpunkt" && mount !== "agenda";
  const cal = skipZeit
    ? null
    : options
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
```

Leave the rest of `applyFilter` (cutPast, category, quartier) unchanged.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd core/web && npx vitest run test/filter.test.ts -t "applyFilter" -v
```

Expected: PASS, including the new test and `with zeit drops treffpunkt and keeps overlapping aktivitaet`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/filter/apply.ts core/web/test/filter.test.ts
git commit -m "$(cat <<'EOF'
fix(web): keep Treffpunkte visible when a dormant Zeit facet is in the URL

EOF
)"
```

---

### Task 2: Omit Zeit labels on Treffpunkte headings

**Files:**
- Modify: `core/web/src/lib/filter/heading.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `filterHeading(state, labelByKey, quartierNameBySlug)`, `filterMetaDescription(...)` — same signatures
- Produces: when `state.typ === "treffpunkt"`, no `ZEIT_HEADING` / `ZEIT_DESCRIPTION` suffix even if `state.zeit !== null`; Aktivitäten and mixed still suffix

- [ ] **Step 1: Write the failing test**

In `describe("filter headings")` after `it("adds zeit labels and a consistent agenda title suffix")`, add:

```ts
  it("omits zeit labels for Treffpunkte", () => {
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: ["meet"],
      quartier: null,
      zeit: "woche",
      page: 1,
    };
    expect(filterHeading(state, labels, names)).toBe("Treffpunkte – Treffen");
    expect(filterMetaDescription(state, labels, names)).toBe(
      "Liste der Treffpunkte, Treffen.",
    );
    expect(
      filterHeading({ ...state, typ: "aktivitaet" }, labels, names),
    ).toBe("Aktivitäten – Treffen – Diese Woche");
  });
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd core/web && npx vitest run test/filter.test.ts -t "omits zeit labels for Treffpunkte" -v
```

Expected: FAIL — heading is `Treffpunkte – Treffen – Diese Woche`.

- [ ] **Step 3: Write minimal implementation**

In `filterHeading`, change the suffix guard:

```ts
  if (state.zeit !== null && state.typ !== "treffpunkt") {
    heading =
      heading.length === 0
        ? ZEIT_HEADING[state.zeit]
        : `${heading} – ${ZEIT_HEADING[state.zeit]}`;
  }
```

In `filterMetaDescription`, the same guard:

```ts
  if (state.zeit !== null && state.typ !== "treffpunkt") {
    core = `${core}, ${ZEIT_DESCRIPTION[state.zeit]}`;
  }
```

`filterPageTitle` and `agendaPageTitle` already call `filterHeading`; do not special-case them.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd core/web && npx vitest run test/filter.test.ts -t "filter headings" -v
```

Expected: PASS, including `adds zeit labels and a consistent agenda title suffix`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/filter/heading.ts core/web/test/filter.test.ts
git commit -m "$(cat <<'EOF'
fix(web): omit Zeit labels on Treffpunkte browse titles

EOF
)"
```

---

### Task 3: Hide Agenda Ansicht and Zeit chips on Treffpunkte

**Files:**
- Modify: `core/web/src/components/AnsichtNav.astro`
- Modify: `core/web/src/components/FilterBar.astro`
- Test: `core/web/test/filter-bar.test.ts`

**Interfaces:**
- Consumes: `AnsichtNav` props `{ current, state, base }`; `FilterBar` props `{ state, base, current }`
- Produces: Agenda item only when `state.typ !== "treffpunkt" || current === "agenda"`; `.filter-bar__zeit` only when `state.typ !== "treffpunkt"`

- [ ] **Step 1: Write the failing tests**

In `core/web/test/filter-bar.test.ts`, add:

```ts
  it("hides Agenda and Zeit chips when typ is Treffpunkte", () => {
    const filterBar = readFileSync(path, "utf8");
    const ansicht = readFileSync(
      join(webRoot, "src/components/AnsichtNav.astro"),
      "utf8",
    );
    expect(ansicht).toContain('state.typ !== "treffpunkt"');
    expect(ansicht).toContain('current === "agenda"');
    expect(filterBar).toContain('state.typ !== "treffpunkt"');
    expect(filterBar).toMatch(
      /state\.typ !== "treffpunkt"[\s\S]*filter-bar__zeit/,
    );
  });
```

Keep the existing “composes … Heute” test — the labels stay in `FilterBar.astro`, they are just gated.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd core/web && npx vitest run test/filter-bar.test.ts -t "hides Agenda and Zeit chips" -v
```

Expected: FAIL — `AnsichtNav` always pushes Agenda; `FilterBar` always renders `.filter-bar__zeit`.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/components/AnsichtNav.astro`, build Liste and Karte always, Agenda only when needed:

```ts
const views = [
  {
    id: "liste" as const,
    label: "Liste",
    href: toggleListeHref(state, base),
  },
  {
    id: "karte" as const,
    label: "Karte",
    href: toggleKarteHref(state, base),
  },
];
if (state.typ !== "treffpunkt" || current === "agenda") {
  views.push({
    id: "agenda" as const,
    label: "Agenda",
    href: toggleAgendaHref(state, base),
  });
}
```

Leave the `<nav>` map unchanged. Liste/Karte hrefs still use the raw `state` (dormant `zeit` stays in the path).

In `core/web/src/components/FilterBar.astro`, wrap the time group:

```astro
    {state.typ !== "treffpunkt" && (
      <p class="filter-bar__zeit">
        {ZEIT_LABELS.map(({ value, label }) => (
          <a
            href={hrefFor(withZeit(state, state.zeit === value ? null : value))}
            aria-current={state.zeit === value ? "true" : undefined}
          >
            {label}
          </a>
        ))}
      </p>
    )}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd core/web && npx vitest run test/filter-bar.test.ts test/reference-layout.test.ts -v
```

Expected: PASS. `reference-layout` still finds `class="ansicht-toggle"` and `AnsichtNav` in the three Seiten.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/AnsichtNav.astro core/web/src/components/FilterBar.astro core/web/test/filter-bar.test.ts
git commit -m "$(cat <<'EOF'
fix(web): hide Agenda and Zeit chips on Treffpunkte browse

EOF
)"
```

---

### Task 4: Do not no-store Treffpunkte pages for dormant Zeit

**Files:**
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Test: `core/web/test/filter-bar.test.ts` (source assertions in the same file as other chrome)

**Interfaces:**
- Consumes: `state.zeit`, `state.typ`
- Produces: `Cache-Control: private, no-store` on Liste/Karte when `state.zeit !== null && state.typ !== "treffpunkt"`; AgendaSeite still always no-store

- [ ] **Step 1: Write the failing test**

In `core/web/test/filter-bar.test.ts`, add:

```ts
  it("does not no-store Treffpunkte Liste/Karte just because zeit is set", () => {
    const liste = readFileSync(
      join(webRoot, "src/components/ListeSeite.astro"),
      "utf8",
    );
    const karte = readFileSync(
      join(webRoot, "src/components/KarteSeite.astro"),
      "utf8",
    );
    const agenda = readFileSync(
      join(webRoot, "src/components/AgendaSeite.astro"),
      "utf8",
    );
    expect(liste).toContain('state.typ !== "treffpunkt"');
    expect(liste).toContain("private, no-store");
    expect(karte).toContain('state.typ !== "treffpunkt"');
    expect(karte).toContain("private, no-store");
    expect(agenda).toContain("private, no-store");
    expect(agenda).not.toContain('state.typ !== "treffpunkt"');
  });
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd core/web && npx vitest run test/filter-bar.test.ts -t "does not no-store Treffpunkte" -v
```

Expected: FAIL — Liste/Karte still key no-store on `state.zeit !== null` only.

- [ ] **Step 3: Write minimal implementation**

In `ListeSeite.astro` and `KarteSeite.astro`, replace:

```ts
if (state.zeit !== null) {
  Astro.response.headers.set("Cache-Control", "private, no-store");
}
```

with:

```ts
if (state.zeit !== null && state.typ !== "treffpunkt") {
  Astro.response.headers.set("Cache-Control", "private, no-store");
}
```

Do not change `AgendaSeite.astro`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd core/web && npx vitest run test/filter-bar.test.ts -v
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/test/filter-bar.test.ts
git commit -m "$(cat <<'EOF'
fix(web): skip no-store on Treffpunkte browse with a dormant Zeit facet

EOF
)"
```

---

### Task 5: Diagnosis HTML — chrome, round-trip, deep Agenda

**Files:**
- Modify: `core/web/test/build-diagnosis.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4 behaviour; `fetchSsr`, `portalNavHtml`, prerendered `de/liste/treffpunkt/kategorie/meet/index.html`
- Produces: Treffpunkte list/map HTML without time chips or Agenda Ansicht; Aktivitäten still have both; `/de/karte/treffpunkt/zeit/heute/` shows places and Header restores `zeit` on Aktivitäten; `/de/agenda/treffpunkt/` still 200 with Agenda current

- [ ] **Step 1: Write the failing assertions**

In `core/web/test/build-diagnosis.test.ts`, next to `portalNavHtml`, add:

```ts
function ansichtHtml(html: string): string {
  const start = html.indexOf('aria-label="Ansicht"');
  const filter = html.indexOf('aria-label="Filter"');
  return html.slice(start, filter === -1 ? undefined : filter);
}
```

In the existing `it("writes /de/ diagnosis HTML for the mini-instance")`, after the `meetFilter` block that currently expects `Heute`:

1. Change `expect(meetFilter).toContain("Heute")` to `expect(meetFilter).not.toContain("Heute")`.
2. Also assert:

```ts
      expect(meetFilter).not.toContain("Dieses Wochenende");
      expect(meetFilter).not.toContain("Diese Woche");
      const meetAnsicht = ansichtHtml(meetListe);
      expect(meetAnsicht).not.toContain("/de/agenda/");
      expect(meetAnsicht).toContain("/de/karte/treffpunkt/");
      expect(meetAnsicht).toContain("/de/liste/treffpunkt/");
```

After the `heutePortal` assertions (Aktivitäten `zeit/heute` already links to `/de/karte/treffpunkt/zeit/heute/`), fetch that Treffpunkte URL and the deep Agenda URL:

```ts
      const treffZeitResponse = await fetchSsr(
        server.origin,
        "/de/karte/treffpunkt/zeit/heute/",
      );
      expect(treffZeitResponse.status).toBe(200);
      expect(treffZeitResponse.headers.get("cache-control") ?? "").not.toMatch(
        /no-store/,
      );
      const treffZeit = await treffZeitResponse.text();
      expectHiddenFilterHeading(treffZeit, "Treffpunkte");
      expect(treffZeit).toContain('href="/de/treffpunkt/park/"');
      const treffZeitFilter = treffZeit.slice(
        treffZeit.indexOf('aria-label="Filter"'),
      );
      expect(treffZeitFilter).not.toContain("Heute");
      expect(ansichtHtml(treffZeit)).not.toContain("/de/agenda/");
      const treffZeitPortal = portalNavHtml(treffZeit);
      expect(treffZeitPortal).toContain(
        'href="/de/agenda/aktivitaet/zeit/heute/"',
      );

      const treffAgendaResponse = await fetchSsr(
        server.origin,
        "/de/agenda/treffpunkt/",
      );
      expect(treffAgendaResponse.status).toBe(200);
      const treffAgenda = await treffAgendaResponse.text();
      expect(ansichtHtml(treffAgenda)).toContain("Agenda");
```

Keep the existing Aktivitäten assertions that `heuteListe` / `heuteAgenda` still contain Agenda Ansicht hrefs and that `heuteAgendaFilter` still has time chips.

- [ ] **Step 2: Run test to verify it fails**

```bash
cd core/web && npx vitest run test/build-diagnosis.test.ts -t "writes /de/ diagnosis HTML" -v
```

Expected: FAIL because `meetFilter` currently contains `Heute` and the new `ansichtHtml` / SSR assertions are not in the file yet. After you add the assertions (Step 1) on top of Tasks 1–4, the run should reach those expects; if Tasks 1–4 are missing, `meetFilter` still has `Heute`.

- [ ] **Step 3: No production changes**

Do not add redirects or new routes. `/de/karte/treffpunkt/zeit/heute/` is already parsed by `pages/de/karte/[...pfad].astro`. This task only changes `build-diagnosis.test.ts`.

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd core/web && npx vitest run test/build-diagnosis.test.ts test/filter.test.ts test/filter-bar.test.ts test/header-nav-defaults.test.ts test/header-filter-state.test.ts -v
```

Expected: PASS. Sitemap tests in `test/filter.test.ts` still assert `locs).not.toContain("/de/liste/treffpunkt/zeit/heute/")`.

- [ ] **Step 5: Commit**

```bash
git add core/web/test/build-diagnosis.test.ts
git commit -m "$(cat <<'EOF'
test(web): assert Treffpunkte browse hides Agenda and Zeit chips

EOF
)"
```
