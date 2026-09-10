# Browse Filter Chrome Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Liste, Karte, and Agenda, show type via a filled header item and put Ansicht, category icons, time, and quartier in one wrapping, JavaScript-free toolbar.

**Architecture:** Pure href helpers (`forPortalType`, `ensureKategorie`) feed the header. `FilterBar.astro` owns Ansicht plus category/time/quartier links and is the only filter chrome on the three browse templates. `FilterState` and path mounts do not change; Header default views still pick Agenda / Karte / Liste.

**Tech Stack:** Astro components, existing filter path helpers, `CategoryIconChip`, Vitest source and HTML assertions, `core/beispiel-stadt` build fixture.

## Global Constraints

- Proof instance: `core/beispiel-stadt`
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`
- Filter URLs stay path segments, usable without JavaScript (real `href`s, native `<details>`)
- Do not change `FilterState`, parse/serialize, `applyFilter`, sitemaps, Abo, or Ansicht mount URLs
- Header default mounts stay: Aktivitäten → Agenda, Treffpunkte → Karte, Ressourcen → Liste
- Do not redesign cards, hub `/de/liste/`, diagnosis, Suche, or the Ressourcen flyout placeholders
- `<title>` / meta / JSON-LD wording stays on `filterHeading` / `filterPageTitle` / `filterMetaDescription`
- Do not commit generated JSON
- User rule: do not create git commits unless the user explicitly asks

---

## File map

| File | Responsibility |
|---|---|
| `core/web/src/lib/filter/hrefs.ts` | `forPortalType`, `ensureKategorie` (plus existing toggles) |
| `core/web/src/lib/liste/card.ts` | Export `resolveConfiguredIconSrc` for toolbar icons |
| `core/web/src/components/Header.astro` | Optional `filterState`; filled current `<summary>`; facet-preserving hrefs |
| `core/web/src/styles/kopf.css` | Current-type fill using `--color-type-*-marker-text` |
| `core/web/src/components/FilterBar.astro` | Ansicht + category icons + time + quartier `<details>` |
| `core/web/src/styles/liste.css` | Toolbar layout; remove `.liste-page-heading`; keep 2.75rem touch |
| `core/web/src/components/ListeSeite.astro` | Hidden `h1`; `filterState`; `FilterBar`; drop type row and `AnsichtNav` |
| `core/web/src/components/KarteSeite.astro` | Same |
| `core/web/src/components/AgendaSeite.astro` | Same (time becomes tap-to-clear) |
| `core/web/test/filter.test.ts` | Helper unit tests |
| `core/web/test/header-filter-state.test.ts` | Header source + CSS for fill and `filterState` |
| `core/web/test/filter-bar.test.ts` | `FilterBar.astro` + toolbar CSS source contracts |
| `core/web/test/reference-layout.test.ts` | Wiring: no `liste-page-heading`, `FilterBar`, `filterState` |
| `core/web/test/touch-targets.test.ts` | Filter/toolbar min-height still 2.75rem |
| `core/web/test/build-diagnosis.test.ts` | Built HTML: hidden `h1`, no type row, header keeps facets |

---

### Task 1: Header filter href helpers

**Files:**
- Modify: `core/web/src/lib/filter/hrefs.ts`
- Test: `core/web/test/filter.test.ts`

**Interfaces:**
- Consumes: `FilterState`, `ListType`, existing `toggleKategorie` / `resetPage`
- Produces:
  - `forPortalType(state: FilterState, typ: ListType): FilterState` — `{ ...state, typ, kategorien: [], page: 1 }`
  - `ensureKategorie(state: FilterState, key: string): FilterState` — page 1; add `key` if missing; do not remove it

- [ ] **Step 1: Write the failing tests**

In `core/web/test/filter.test.ts`, import the new helpers and add this case inside `describe("filter href helpers and paths")` (same `base` as the existing tests):

```ts
it("forPortalType clears categories and keep facets; ensureKategorie never turns a key off", () => {
  const withPlace = {
    ...base,
    quartier: "testquartier",
    zeit: "heute" as const,
  };
  expect(forPortalType(withPlace, "aktivitaet")).toEqual({
    typ: "aktivitaet",
    kategorien: [],
    quartier: "testquartier",
    zeit: "heute",
    page: 1,
  });
  expect(ensureKategorie(withPlace, "meet")).toEqual({
    ...withPlace,
    page: 1,
  });
  expect(ensureKategorie(withPlace, "food")).toEqual({
    typ: "treffpunkt",
    kategorien: ["food", "meet"],
    quartier: "testquartier",
    zeit: "heute",
    page: 1,
  });
  expect(
    ensureKategorie({ ...withPlace, typ: "aktivitaet", page: 1 }, "meet"),
  ).toEqual({
    typ: "aktivitaet",
    kategorien: ["meet"],
    quartier: "testquartier",
    zeit: "heute",
    page: 1,
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run from `core/web`:

```bash
npm test -- test/filter.test.ts
```

Expected: FAIL — `forPortalType` / `ensureKategorie` are not exported.

- [ ] **Step 3: Minimal implementation**

In `core/web/src/lib/filter/hrefs.ts` add:

```ts
export function forPortalType(
  state: FilterState,
  typ: ListType,
): FilterState {
  return resetPage({ ...state, typ, kategorien: [] });
}

export function ensureKategorie(
  state: FilterState,
  key: string,
): FilterState {
  if (state.kategorien.includes(key)) {
    return resetPage(state);
  }
  return toggleKategorie(state, key);
}
```

`ListType` is already imported from `../liste/constants`.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
npm test -- test/filter.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit** (only if the user asked to commit)

```bash
git add core/web/src/lib/filter/hrefs.ts core/web/test/filter.test.ts
git commit -m "feat(web): keep quartier and time when switching header type"
```

---

### Task 2: Header filterState and filled current type

**Files:**
- Modify: `core/web/src/components/Header.astro`
- Modify: `core/web/src/styles/kopf.css`
- Create: `core/web/test/header-filter-state.test.ts`
- Modify: `core/web/test/header-nav-defaults.test.ts` (must still see `agendaFilterPath` / `karteFilterPath`)

**Interfaces:**
- Consumes: `forPortalType`, `ensureKategorie`, `toggleKategorie`, `headerFilterPath` (existing)
- Produces: `Header` props `{ base, activeType?: EntityTypeKey | null, filterState?: FilterState | null, searchFormId?: string }`. Effective type is `filterState?.typ ?? activeType ?? null`. Browse pages will pass `filterState` in Task 4; other pages keep `activeType` only.

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/header-filter-state.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("Header filter state and current type", () => {
  const header = readFileSync(
    join(webRoot, "src/components/Header.astro"),
    "utf8",
  );
  const kopfCss = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

  it("accepts filterState and builds type/category hrefs from it", () => {
    expect(header).toContain("filterState");
    expect(header).toContain("forPortalType");
    expect(header).toContain("ensureKategorie");
    expect(header).toMatch(/aria-current=\{activeType === "aktivitaet" \? "true"/);
    expect(header).toContain("site-header__group--current");
  });

  it("fills the current summary with type colour and marker-text", () => {
    expect(kopfCss).toContain(".site-header__group--current");
    expect(kopfCss).toMatch(
      /\.site-header__group--aktivitaet\s*\{[^}]*--group-on-fill:\s*var\(--color-type-aktivitaet-marker-text\)/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current summary\s*\{[^}]*background:\s*var\(--group-color\)/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__group--current summary\s*\{[^}]*color:\s*var\(--group-on-fill\)/s,
    );
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test -- test/header-filter-state.test.ts
```

Expected: FAIL — `Header.astro` has no `filterState` / `forPortalType`.

- [ ] **Step 3: Minimal Header + CSS**

`Header.astro` props and hrefs (keep `headerFilterPath` / default mounts as they are):

```ts
interface Props {
  base: string;
  activeType?: EntityTypeKey | null;
  filterState?: FilterState | null;
  searchFormId?: string;
}

const {
  base,
  activeType: activeTypeProp = null,
  filterState = null,
  searchFormId,
} = Astro.props;
const activeType = filterState?.typ ?? activeTypeProp;

function typeHref(typ: PortalType): string {
  const next =
    filterState === null ? typeState(typ) : forPortalType(filterState, typ);
  return headerFilterPath(typ, next);
}

function categoryHref(typ: "treffpunkt" | "aktivitaet", key: string): string {
  if (filterState === null) {
    return headerFilterPath(typ, toggleKategorie(typeState(typ), key));
  }
  if (filterState.typ === typ) {
    return headerFilterPath(typ, toggleKategorie(filterState, key));
  }
  return headerFilterPath(
    typ,
    ensureKategorie({ ...filterState, typ, page: 1 }, key),
  );
}

function groupClass(typ: PortalType): string {
  const current = activeType === typ ? " site-header__group--current" : "";
  return `site-header__group site-header__group--${typ}${current}`;
}
```

On each portal `<details>`, use `class={groupClass("aktivitaet")}` (and ressource / treffpunkt). On each `<summary>`:

```astro
<summary aria-current={activeType === "aktivitaet" ? "true" : undefined}>
  Aktivitäten<NavArrow />
</summary>
```

(same for Ressourcen and Treffpunkte).

Import `forPortalType` and `ensureKategorie` from `../lib/filter/hrefs`.

In `kopf.css`, add `--group-on-fill` next to each `--group-color`:

```css
.site-header__group--aktivitaet {
  --group-color: var(--color-type-aktivitaet);
  --group-on-fill: var(--color-type-aktivitaet-marker-text);
}
.site-header__group--ressource {
  --group-color: var(--color-type-ressource);
  --group-on-fill: var(--color-type-ressource-marker-text);
}
.site-header__group--treffpunkt {
  --group-color: var(--color-type-treffpunkt);
  --group-on-fill: var(--color-type-treffpunkt-marker-text);
}

.site-header__group--current summary {
  background: var(--group-color);
  color: var(--group-on-fill);
}

.site-header__group--current summary::before {
  display: none;
}

.site-header__group--current .site-header__arrow {
  color: var(--group-on-fill);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
npm test -- test/header-filter-state.test.ts test/header-nav-defaults.test.ts test/header-ressourcen.test.ts
```

Expected: PASS. Default mounts and Ressourcen placeholders unchanged.

- [ ] **Step 5: Commit** (only if the user asked to commit)

```bash
git add core/web/src/components/Header.astro core/web/src/styles/kopf.css core/web/test/header-filter-state.test.ts
git commit -m "feat(web): fill the active header type and honour filterState"
```

---

### Task 3: FilterBar component and toolbar CSS

**Files:**
- Create: `core/web/src/components/FilterBar.astro`
- Modify: `core/web/src/lib/liste/card.ts` (export `resolveConfiguredIconSrc`)
- Modify: `core/web/src/styles/liste.css`
- Create: `core/web/test/filter-bar.test.ts`
- Modify: `core/web/test/touch-targets.test.ts` if the Filter selector changes

**Interfaces:**
- Consumes: `FilterState`, `AnsichtNav`, `CategoryIconChip`, `toggleKategorie`, `withZeit`, `withQuartier`, `filterPagePath` / `karteFilterPath` / `agendaFilterPath`, `loadKategorien`, `loadQuartiere`, `loadTheme`, `resolveConfiguredIconSrc(configuredPath: string | undefined, base: string): string | null`
- Produces: `FilterBar` props `{ state: FilterState; base: string; current: "liste" | "karte" | "agenda" }`

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/filter-bar.test.ts`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("FilterBar", () => {
  const path = join(webRoot, "src/components/FilterBar.astro");
  const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");

  it("exists and composes Ansicht, icon categories, time, and quartier details", () => {
    expect(existsSync(path)).toBe(true);
    const src = readFileSync(path, "utf8");
    expect(src).toContain('class="filter-bar"');
    expect(src).toContain("<AnsichtNav");
    expect(src).toContain("CategoryIconChip");
    expect(src).toContain("toggleKategorie");
    expect(src).toContain("withZeit");
    expect(src).toContain('aria-label="Filter"');
    expect(src).toContain("<details");
    expect(src).toContain("Alle Quartiere");
    expect(src).toContain("Heute");
    expect(src).toContain("Dieses Wochenende");
    expect(src).toContain("Diese Woche");
    expect(src).not.toContain("LIST_HEADING");
    expect(src).not.toContain("withTyp");
  });

  it("styles a wrapping toolbar with quartier at the end", () => {
    expect(css).toMatch(/\.filter-bar\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(
      /\.filter-bar__quartier\s*\{[^}]*margin-inline-start:\s*auto/s,
    );
    expect(css).toMatch(
      /\.filter-bar__quartier summary\s*\{[^}]*border-radius:\s*0 0\.75rem 0\.75rem 0\.75rem/s,
    );
  });
});
```

In `core/web/test/touch-targets.test.ts`, keep the `nav[aria-label="Filter"]` 2.75rem rule. Add that `.filter-bar__kategorie` and `.filter-bar__quartier summary` also use `min-height: 2.75rem` (and min-width 2.75rem on the icon links).

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test -- test/filter-bar.test.ts
```

Expected: FAIL — `FilterBar.astro` does not exist.

- [ ] **Step 3: Export icon helper and implement FilterBar + CSS**

In `core/web/src/lib/liste/card.ts`, change `function resolveConfiguredIconSrc` to `export function resolveConfiguredIconSrc`.

Create `core/web/src/components/FilterBar.astro`:

```astro
---
import { loadKategorien, loadQuartiere } from "../lib/export/load-config";
import { toggleKategorie, withQuartier, withZeit } from "../lib/filter/hrefs";
import { filterPagePath } from "../lib/filter/paths";
import type { FilterState } from "../lib/filter/state";
import { agendaFilterPath } from "../lib/agenda/paths";
import { karteFilterPath } from "../lib/karte/paths";
import { resolveConfiguredIconSrc } from "../lib/liste/card";
import { resolveInstanceDir } from "../lib/paths";
import { loadTheme } from "../lib/theme/load-theme";
import type { ZeitFacette } from "../lib/zeit/windows";
import AnsichtNav from "./AnsichtNav.astro";
import CategoryIconChip from "./CategoryIconChip.astro";
import NavArrow from "./NavArrow.astro";

interface Props {
  state: FilterState;
  base: string;
  current: "liste" | "karte" | "agenda";
}

const { state, base, current } = Astro.props;
const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const kategorien = loadKategorien(instanceDir);
const quartiere = loadQuartiere(instanceDir);
const themeAssets = loadTheme(instanceDir).assets;
const hrefFor =
  current === "karte"
    ? (next: FilterState) => karteFilterPath(next, base)
    : current === "agenda"
      ? (next: FilterState) => agendaFilterPath(next, base)
      : (next: FilterState) => filterPagePath(next, base);
const quartierName =
  state.quartier === null
    ? null
    : (quartiere.find((q) => q.slug === state.quartier)?.name ?? state.quartier);
const ZEIT_LABELS: { value: ZeitFacette; label: string }[] = [
  { value: "heute", label: "Heute" },
  { value: "wochenende", label: "Dieses Wochenende" },
  { value: "woche", label: "Diese Woche" },
];
const typeVars =
  state.typ === null
    ? "--filter-type: var(--color-ink); --filter-on: var(--color-paper); --marker-bg: var(--color-ink); --marker-text: var(--color-paper);"
    : `--filter-type: var(--color-type-${state.typ}); --filter-on: var(--color-type-${state.typ}-marker-text); --marker-bg: var(--color-type-${state.typ}-marker); --marker-text: var(--color-type-${state.typ}-marker-text);`;
---

<div class="filter-bar" style={typeVars}>
  <AnsichtNav current={current} state={state} base={base} />
  <nav aria-label="Filter">
    <ul class="filter-bar__kategorien">
      {kategorien.map((kat) => {
        const selected = state.kategorien.includes(kat.key);
        return (
          <li>
            <a
              class="filter-bar__kategorie"
              href={hrefFor(toggleKategorie(state, kat.key))}
              aria-current={selected ? "true" : undefined}
            >
              <CategoryIconChip
                icon={{
                  key: kat.key,
                  label: kat.labelDe,
                  src: resolveConfiguredIconSrc(themeAssets.icons[kat.key], base),
                }}
              />
            </a>
          </li>
        );
      })}
    </ul>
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
    <details class="filter-bar__quartier">
      <summary>
        {quartierName ?? "Quartier"}
        <NavArrow />
      </summary>
      <ul>
        <li>
          <a href={hrefFor(withQuartier(state, null))}>Alle Quartiere</a>
        </li>
        {quartiere.map((q) =>
          state.quartier === q.slug ? (
            <li>
              <span aria-current="true">{q.name}</span>
            </li>
          ) : (
            <li>
              <a href={hrefFor(withQuartier(state, q.slug))}>{q.name}</a>
            </li>
          ),
        )}
      </ul>
    </details>
  </nav>
</div>
```

Add CSS to `liste.css` (keep existing `.ansicht-toggle` rules; zero its extra block margin when nested):

```css
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-block-end: 1rem;
}

.filter-bar .ansicht-toggle {
  margin-block: 0;
}

.filter-bar > nav[aria-label="Filter"] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  flex: 1 1 auto;
  min-inline-size: 0;
}

.filter-bar__kategorien {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.filter-bar__kategorie {
  align-items: center;
  display: inline-flex;
  justify-content: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
}

.filter-bar__kategorie .category-icon-chip {
  align-items: center;
  background: var(--color-paper, #fff);
  border: 2px solid var(--marker-text, var(--color-ink));
  border-radius: 50%;
  box-sizing: border-box;
  color: var(--marker-text, var(--color-ink));
  display: inline-flex;
  height: 44px;
  justify-content: center;
  width: 44px;
}

.filter-bar__kategorie[aria-current="true"] .category-icon-chip {
  background: var(--filter-type);
  border-color: var(--filter-on);
  color: var(--filter-on);
}

.filter-bar__zeit {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

.filter-bar__quartier {
  margin-inline-start: auto;
}

.filter-bar__quartier summary {
  align-items: center;
  border: 2px solid var(--color-ink, #231f20);
  border-radius: 0 0.75rem 0.75rem 0.75rem;
  cursor: pointer;
  display: inline-flex;
  font-weight: 900;
  gap: 0.5rem;
  list-style: none;
  min-height: 2.75rem;
  padding-inline: 0.75rem;
}

.filter-bar__quartier summary::-webkit-details-marker {
  display: none;
}

.filter-bar__quartier .site-header__arrow {
  color: var(--color-ink, #231f20);
}

.filter-bar__quartier ul {
  list-style: none;
  margin: 0;
  padding: 0.35rem 0 0;
}

nav[aria-label="Filter"] a,
nav[aria-label="Filter"] span[aria-current="true"],
nav[aria-label="Filter"] span[aria-current="page"] {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding-block: 0.35rem;
}

.filter-bar__zeit a[aria-current="true"] {
  background: var(--color-ink, #231f20);
  color: var(--color-paper, #fff);
  padding-inline: 0.35rem;
}
```

Update the existing `nav[aria-label="Filter"]` rule so it does not fight the new one (one combined selector is enough). Do **not** delete `.ansicht-toggle` styles.

Leave `.liste-page-heading` in CSS until Task 4 removes the last user.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
npm test -- test/filter-bar.test.ts test/touch-targets.test.ts
```

Expected: PASS. Format with `npm run lint:fix` if biome complains about FilterBar import order (agenda/karte imports before filter).

- [ ] **Step 5: Commit** (only if the user asked to commit)

```bash
git add core/web/src/components/FilterBar.astro core/web/src/lib/liste/card.ts core/web/src/styles/liste.css core/web/test/filter-bar.test.ts core/web/test/touch-targets.test.ts
git commit -m "feat(web): add shared FilterBar with icon, time, and quartier controls"
```

---

### Task 4: Wire browse pages and drop the heading

**Files:**
- Modify: `core/web/src/components/ListeSeite.astro`
- Modify: `core/web/src/components/KarteSeite.astro`
- Modify: `core/web/src/components/AgendaSeite.astro`
- Modify: `core/web/src/styles/liste.css` (delete `.liste-page-heading` and `::after`)
- Modify: `core/web/test/reference-layout.test.ts`

**Interfaces:**
- Consumes: `FilterBar`, `Header` `filterState`, `filterHeading`
- Produces: typed/mixed browse pages with `<h1 class="visually-hidden">{heading}</h1>` and one `FilterBar`; no type chip row; no `AnsichtNav` import on the three templates

- [ ] **Step 1: Write the failing tests**

In `core/web/test/reference-layout.test.ts`:

1. Change the Header wiring assertions from `activeType={state.typ}` to `filterState={state}` for ListeSeite, KarteSeite, AgendaSeite. Detail pages still use `activeType="aktivitaet"` etc.
2. Replace the `AnsichtNav current=` assertions on those three files with `FilterBar` + `current="liste"` / `"karte"` / `"agenda"`. Keep `AnsichtNav.astro` existence and `ansicht-toggle` checks.
3. Replace the test `"styles single-type list, map and agenda headings but keeps mixed hubs neutral"`:

```ts
it("hides browse headings and uses FilterBar instead of liste-page-heading", () => {
  const css = read("styles/liste.css");
  expect(css).not.toContain(".liste-page-heading");

  for (const page of [
    "components/ListeSeite.astro",
    "components/KarteSeite.astro",
    "components/AgendaSeite.astro",
  ]) {
    const source = read(page);
    expect(source).not.toContain("liste-page-heading");
    expect(source).toContain('class="visually-hidden"');
    expect(source).toContain("<FilterBar");
    expect(source).toContain("filterState={state}");
    expect(source).not.toContain("LIST_TYPES");
    expect(source).not.toContain("withTyp");
  }

  expect(read("pages/de/liste/index.astro")).toContain("<h1>Liste</h1>");
  expect(read("pages/de/karte/index.astro")).toContain("<h1>Karte</h1>");
  expect(read("pages/de/liste/index.astro")).not.toContain("FilterBar");
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
npm test -- test/reference-layout.test.ts
```

Expected: FAIL — pages still have `liste-page-heading` and `AnsichtNav`.

- [ ] **Step 3: Wire the three templates**

On `ListeSeite.astro`, `KarteSeite.astro`, and `AgendaSeite.astro`:

- `<Header base={base} filterState={state} />`
- Replace the visible typed/plain `h1` with:

```astro
<h1 class="visually-hidden">{heading}</h1>
```

- Remove `AnsichtNav` and the entire `<nav aria-label="Filter">` block (type / category / quartier / zeit paragraphs).
- Place `<FilterBar state={state} base={base} current="liste" />` (or `"karte"` / `"agenda"`) immediately after Header.
- On Agenda, keep `<p class="agenda-stand">` **after** `FilterBar`.
- Drop unused imports: `LIST_HEADING`, `LIST_TYPES`, `withTyp`, `toggleKategorie`, `withQuartier`, `withZeit`, `AnsichtNav`. Keep `withPage` on ListeSeite. Keep `kategorien` / `quartiere` / `themeAssets` where `cardModel` / map still need them.

Delete `.liste-page-heading` and `.liste-page-heading::after` from `liste.css`.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
npm test -- test/reference-layout.test.ts test/filter-bar.test.ts test/header-filter-state.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit** (only if the user asked to commit)

```bash
git add core/web/src/components/ListeSeite.astro core/web/src/components/KarteSeite.astro core/web/src/components/AgendaSeite.astro core/web/src/styles/liste.css core/web/test/reference-layout.test.ts
git commit -m "feat(web): replace browse heading and type row with FilterBar"
```

---

### Task 5: Built HTML acceptance

**Files:**
- Modify: `core/web/test/build-diagnosis.test.ts`

**Interfaces:**
- Consumes: Task 4 markup; Task 2 header hrefs; beispiel-stadt keys `food` / `make` / `meet`, quartier `testquartier`
- Produces: updated HTML assertions in the existing diagnosis build test

- [ ] **Step 1: Write the failing assertions**

In `core/web/test/build-diagnosis.test.ts` replace `expectTypedPageHeading` with:

```ts
function expectHiddenFilterHeading(html: string, label: string): void {
  expect(html).not.toContain('class="liste-page-heading"');
  expect(html).toMatch(
    new RegExp(
      `<h1 class="visually-hidden">\\s*${escapeRegExp(label)}\\s*</h1>`,
    ),
  );
}
```

Call it where `expectTypedPageHeading` is used today (`treffKarte`, `treffListe`, `meetListe`) with the same labels.

On mixed `de/liste/quartier/testquartier/index.html`, change:

```ts
expect(mixedQ).toContain("<h1>In Testquartier</h1>");
expect(mixedQ).not.toContain('class="liste-page-heading"');
```

to:

```ts
expectHiddenFilterHeading(mixedQ, "In Testquartier");
```

Hub `/de/liste/` still must **not** contain `aria-label="Filter"`.

Add a helper that slices portal nav the same way `expectSiteKopf` does. On `meetListe` (`/de/liste/treffpunkt/kategorie/meet/`):

```ts
const meetPortal = meetListe.slice(
  meetListe.indexOf('aria-label="Portalnavigation"'),
  meetListe.indexOf("header-search"),
);
expect(meetPortal).toContain('href="/de/agenda/aktivitaet/"');
expect(meetPortal).toContain('href="/de/karte/treffpunkt/"');
expect(meetPortal).toContain(
  'href="/de/agenda/aktivitaet/kategorie/food+meet/"',
);
expect(meetPortal).toContain('href="/de/liste/ressource/"');
```

`Alle Ressourcen` is `forPortalType(meetState, "ressource")` → `/de/liste/ressource/`. `expectSiteKopf` already requires that href.

Same-type toggle: on `meetListe`, Treffpunkte menu **Treffen** (`meet`) toggles off → `/de/karte/treffpunkt/` (default mount, no kategorie). Treffpunkte **Essen** (`food`) toggles on → `/de/karte/treffpunkt/kategorie/food+meet/`.

```ts
expect(meetPortal).toContain('href="/de/karte/treffpunkt/kategorie/food+meet/"');
```

Filter nav on `meetListe`:

```ts
const meetFilter = meetListe.slice(meetListe.indexOf('aria-label="Filter"'));
expect(meetFilter).not.toContain(">Treffpunkte<");
expect(meetFilter).not.toContain(">Aktivitäten<");
expect(meetFilter).not.toContain(">Ressourcen<");
expect(meetFilter).not.toContain(">Alle<");
expect(meetFilter).toContain("Alle Quartiere");
expect(meetFilter).toContain("Heute");
expect(meetListe).toContain('class="filter-bar"');
expect(meetListe).toContain('class="site-header__group--current"');
```

On `treffListe`, the Treffpunkte `<summary>` in portal nav must include `aria-current="true"`. Aktivitäten and Ressourcen summaries must not.

On `heuteListe` (`de/liste/aktivitaet/zeit/heute/`), portal **Alle Treffpunkte** keeps zeit:

```ts
expect(heutePortal).toContain('href="/de/karte/treffpunkt/zeit/heute/"');
expect(heutePortal).toContain('href="/de/agenda/aktivitaet/zeit/heute/"');
```

Agenda active zeit must be a link (tap-to-clear), not only a `<span aria-current="page">`. Pick a built agenda+heute page if one exists in this fixture; otherwise assert in `AgendaSeite.astro` source (already in FilterBar) and in `heuteListe` time links:

```ts
expect(heuteListe).toContain('href="/de/liste/aktivitaet/"'); // clearing heute from the time control
```

- [ ] **Step 2: Run the diagnosis test to verify it fails**

From `core/web`:

```bash
npm test -- test/build-diagnosis.test.ts
```

Expected: FAIL on heading / portal href / type-row assertions (this test rebuilds; timeout is `BUILD_TEST_TIMEOUT`).

- [ ] **Step 3: Fix any markup mismatches**

If portal hrefs differ, fix Header helpers — do not weaken default-mount assertions in `expectSiteKopf`. Unfiltered typed pages still use empty `typeState` when `filterState` has no extra facets: `/de/liste/treffpunkt/` → Alle Aktivitäten `/de/agenda/aktivitaet/`. `expectSiteKopf` already requires those on every page including diagnosis; **filtered** pages will contain **additional** hrefs. `expectSiteKopf` currently forbids `href="/de/liste/treffpunkt/"` **inside portal nav**. After this change, Treffpunkte **Alle Treffpunkte** on a meet list page is `/de/karte/treffpunkt/` (categories cleared, karte mount) — still no `/de/liste/treffpunkt/` in the portal. Good.

If `expectSiteKopf` fails because a filtered page’s portal now includes `/de/liste/treffpunkt/` as a toggle-off-meet link: that link is karte, not liste. Ressourcen stays liste.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- test/build-diagnosis.test.ts test/reference-layout.test.ts test/filter-bar.test.ts test/header-filter-state.test.ts test/header-nav-defaults.test.ts test/filter.test.ts
```

Expected: PASS. Then `npm run lint` and `npm run typecheck` from `core/web`.

- [ ] **Step 5: Commit** (only if the user asked to commit)

```bash
git add core/web/test/build-diagnosis.test.ts
git commit -m "test(web): expect hidden browse headings and facet-preserving header"
```

---

## Spec coverage (self-review)

| Spec | Task |
|---|---|
| §4.1 Hidden `h1`, remove `liste-page-heading` | 4, 5 |
| §4.2 Filled header + `aria-current` + marker-text | 2, 5 |
| §4.3 One wrapping toolbar, no type row | 3, 4, 5 |
| §5.1 `FilterBar` includes `AnsichtNav` | 3, 4 |
| §5.2 Icon multi-select, current mount | 3, 5 |
| §5.3 Time tap-to-clear including Agenda | 3, 4, 5 |
| §5.4 Quartier `<details>`, Alle Quartiere, no self-clear | 3, 5 |
| §6 Header `filterState`, Alle clears cats, cross-type `ensureKategorie`, default mounts | 1, 2, 5 |
| §6.3 Ressourcen placeholders | 2 (unchanged) |
| §7 Mixed URL, hub, empty results, paging | 4, 5 |
| §8 JS-free links + details | 3, 5 |
| Hub no toolbar | 4, 5 (unchanged hub) |
