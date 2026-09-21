# Detail ZVV Action Rail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put an icon-only tram control in a margin rail on every geolocated detail page, opening a generated ZVV Fahrplan URL, and hide the `Anreise (ZVV)` merkmale from the page.

**Architecture:** A pure `zvvFahrplanHref` helper builds the existing ZVV query (`toname` + `tolat` + `tolon`) from the listing title and `resolveMapPin`. `DetailActions.astro` renders one square link when that href exists. `treffpunktDetails` drops merkmale whose German label is exactly `Anreise (ZVV)`. Pipeline YAML and stored JSON stay unchanged.

**Tech Stack:** Astro, CSS grid, Vitest (pure functions + built HTML/CSS). No network to zvv.ch.

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-21-detail-zvv-rail-design.md`.
- Shared core must not import or hardcode `instance-zuerich` or source IDs.
- Proof instance for CI remains `core/beispiel-stadt`.
- Tests and CI perform no network requests.
- No resources from foreign hosts.
- Visual: Quiet Seasonal Atlas (`DESIGN.md`); no drop shadows, no pills, no third Roboto cut.
- Do not change ingest, quellen YAML, or `resolveMapPin`.
- Do not send the street address to ZVV. Do not reuse source `zvv_link`.
- Isolated worktree is created at execution time via `superpowers:using-git-worktrees`.

---

## File Map

### New files

- `core/web/src/lib/detail/zvv.ts` — `zvvFahrplanHref({ title, lat, lon })`
- `core/web/src/components/DetailActions.astro` — rail `<aside>` with one tram `<a>`
- `core/web/test/detail-zvv.test.ts` — helper, merkmale hide, CSS contract, built HTML

### Modified files

- `core/web/src/lib/detail/treffpunkt-model.ts` — skip `Anreise (ZVV)` in `parseMerkmale`
- `core/web/test/detail.test.ts` — unit cases for the skipped merkmale
- `core/web/src/styles/theme.css` — widen `.page-shell--detail-prose` when the rail is present
- `core/web/src/styles/detail.css` — hero grid + rail chrome
- `core/web/src/pages/de/treffpunkt/[slug].astro`
- `core/web/src/pages/de/aktivitaet/[slug].astro`
- `core/web/src/pages/de/ressource/[slug].astro`
- `core/web/test/touch-targets.test.ts` — 2.75rem on `.detail-actions a`

### Unchanged (do not edit)

- `core/web/src/lib/karte/resolve-pin.ts`
- `instance-zuerich/quellen/*.yml`
- Pipeline / ingest / canonical JSON shape
- Mini-instance `ÖV-Anbindung` merkmale (label is not `Anreise (ZVV)`; its zvv.ch URL must still render)

---

### Task 1: ZVV Fahrplan URL helper

**Files:**
- Create: `core/web/src/lib/detail/zvv.ts`
- Create: `core/web/test/detail-zvv.test.ts` (helper describe only in this task)

**Interfaces:**
- Produces: `export function zvvFahrplanHref(input: { title: string; lat: number; lon: number }): string | null`
- Returns `null` when `title.trim()` is empty, or when `lat`/`lon` are not finite numbers
- Otherwise `https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?` plus `URLSearchParams` keys `toname`, `tolat`, `tolon`
- Do not prefix the city. Do not add `from*` params. Do not round lat/lon.

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/detail-zvv.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { zvvFahrplanHref } from "../src/lib/detail/zvv";

function parseHref(href: string): URL {
  return new URL(href);
}

describe("zvvFahrplanHref", () => {
  it("builds the Fahrplan URL from title and pin coordinates", () => {
    const href = zvvFahrplanHref({
      title: "Glaubten-Müseli (Süd)",
      lat: 47.40754,
      lon: 8.512166,
    });
    expect(href).not.toBeNull();
    const url = parseHref(href!);
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("www.zvv.ch");
    expect(url.pathname).toBe(
      "/de/fahrplan-und-informationen/fahrplan.html",
    );
    expect(url.searchParams.get("toname")).toBe("Glaubten-Müseli (Süd)");
    expect(url.searchParams.get("tolat")).toBe("47.40754");
    expect(url.searchParams.get("tolon")).toBe("8.512166");
    expect(url.searchParams.has("fromname")).toBe(false);
  });

  it("encodes special characters so decoded toname round-trips", () => {
    const href = zvvFahrplanHref({
      title: "Park & Café, Zürich",
      lat: 47.38,
      lon: 8.54,
    });
    expect(href).not.toBeNull();
    expect(parseHref(href!).searchParams.get("toname")).toBe(
      "Park & Café, Zürich",
    );
  });

  it("returns null for an empty title", () => {
    expect(
      zvvFahrplanHref({ title: "   ", lat: 47.38, lon: 8.54 }),
    ).toBeNull();
  });

  it("returns null for non-finite coordinates", () => {
    expect(
      zvvFahrplanHref({
        title: "Park",
        lat: Number.NaN,
        lon: 8.54,
      }),
    ).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts`

Expected: FAIL — `Cannot find module '../src/lib/detail/zvv'` (or `zvvFahrplanHref is not a function`).

- [ ] **Step 3: Write minimal implementation**

Create `core/web/src/lib/detail/zvv.ts`:

```ts
export function zvvFahrplanHref(input: {
  title: string;
  lat: number;
  lon: number;
}): string | null {
  const title = input.title.trim();
  if (title.length === 0) {
    return null;
  }
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lon)) {
    return null;
  }
  const params = new URLSearchParams({
    toname: title,
    tolat: String(input.lat),
    tolon: String(input.lon),
  });
  return `https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?${params}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts`

Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/detail/zvv.ts core/web/test/detail-zvv.test.ts
git commit -m "$(cat <<'EOF'
Build ZVV Fahrplan URLs from title and pin coordinates.

EOF
)"
```

---

### Task 2: Hide `Anreise (ZVV)` in the merkmale model

**Files:**
- Modify: `core/web/src/lib/detail/treffpunkt-model.ts` (`parseMerkmale`)
- Modify: `core/web/test/detail.test.ts` (`describe("treffpunktDetails")`)

**Interfaces:**
- Consumes: existing `treffpunktDetails(entity)` / `parseMerkmale`
- Produces: merkmale whose trimmed `bezeichnung.de` is exactly `Anreise (ZVV)` never appear in the model
- Do not match on URL host. Mini-instance `ÖV-Anbindung` with a zvv.ch URL must still appear.

- [ ] **Step 1: Write the failing tests**

In `core/web/test/detail.test.ts`, inside `describe("treffpunktDetails")`, add:

```ts
  it("drops Anreise (ZVV) merkmale and keeps other hinweise", () => {
    const details = treffpunktDetails(
      entity({
        merkmale: [
          {
            gruppe: "hinweis",
            bezeichnung: { de: "Anreise (ZVV)" },
            werte: [
              "https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?toname=Park",
            ],
          },
          {
            gruppe: "hinweis",
            bezeichnung: { de: "ÖV-Anbindung" },
            werte: ["https://www.zvv.ch/de/index.html"],
          },
        ],
      }),
    );
    expect(details?.merkmale.hinweis.map((item) => item.label)).toEqual([
      "ÖV-Anbindung",
    ]);
  });

  it("returns null when Anreise (ZVV) is the only extra field", () => {
    expect(
      treffpunktDetails(
        entity({
          merkmale: [
            {
              gruppe: "hinweis",
              bezeichnung: { de: "Anreise (ZVV)" },
              werte: ["https://www.zvv.ch/de"],
            },
          ],
        }),
      ),
    ).toBeNull();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npx vitest run test/detail.test.ts -t "Anreise"`

Expected: FAIL — first test still includes `Anreise (ZVV)`; second test returns a model instead of `null`.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/detail/treffpunkt-model.ts`, after `labelDe` succeeds inside `parseMerkmale`, skip that item when the label is exactly `Anreise (ZVV)`:

```ts
    const label = labelDe(source.bezeichnung);
    if (label === null) {
      continue;
    }
    if (label === "Anreise (ZVV)") {
      continue;
    }
```

Do not change `formatMerkmalValueParts`. Do not filter by `zvv.ch`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/detail.test.ts -t "treffpunktDetails|Anreise|Zusatzangaben|tp_park"`

Expected: PASS. The existing `renders committed tp_park Zusatzangaben` case must still contain `www.zvv.ch/de/index.html` (label `ÖV-Anbindung`).

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/detail/treffpunkt-model.ts core/web/test/detail.test.ts
git commit -m "$(cat <<'EOF'
Hide Anreise (ZVV) merkmale on Treffpunkt detail.

EOF
)"
```

---

### Task 3: Rail component and CSS

**Files:**
- Create: `core/web/src/components/DetailActions.astro`
- Modify: `core/web/src/styles/detail.css`
- Modify: `core/web/src/styles/theme.css`
- Modify: `core/web/test/detail-zvv.test.ts` (CSS + component source assertions)
- Modify: `core/web/test/touch-targets.test.ts`

**Interfaces:**
- Consumes: `zvvHref: string | null`
- Produces: when href is non-null, `<aside class="detail-actions">` containing one `<a class="detail-actions__zvv" aria-label="Fahrplan (ZVV)" title="Fahrplan (ZVV)" href={zvvHref}>` and an inline tram SVG (`aria-hidden`, `currentColor`, 24×24)
- Produces nothing when `zvvHref` is `null`
- No `target="_blank"`. No `marker-link`. No group label on the aside.

- [ ] **Step 1: Write the failing tests**

Append to `core/web/test/detail-zvv.test.ts` (keep the helper import; add `readFileSync` / `join` / `webRoot`):

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { webRoot } from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("DetailActions source", () => {
  const src = readSrc("components/DetailActions.astro");

  it("is an aside of icon-only Fahrplan links without a new tab", () => {
    expect(src).toContain('class="detail-actions"');
    expect(src).toContain('class="detail-actions__zvv"');
    expect(src).toContain('aria-label="Fahrplan (ZVV)"');
    expect(src).toContain('title="Fahrplan (ZVV)"');
    expect(src).toContain("viewBox=\"0 0 24 24\"");
    expect(src).toContain("currentColor");
    expect(src).not.toContain("marker-link");
    expect(src).not.toContain('target="_blank"');
    expect(src).not.toContain("<button");
  });
});

describe("detail action rail CSS", () => {
  const detailCss = readSrc("styles/detail.css");
  const themeCss = readSrc("styles/theme.css");

  it("keeps 48rem prose and places a 2.75rem rail from 54rem up", () => {
    expect(themeCss).toMatch(
      /\.page-shell--detail-prose:has\(\.detail-actions\)\s*\{[^}]*max-inline-size:\s*min\(\s*calc\(\s*var\(--detail-prose-max-inline\)\s*\+\s*1rem\s*\+\s*2\.75rem\s*\)/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero\s*\{[^}]*display:\s*grid/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*row/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero:has\(>\s*\.detail-actions\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*var\(--detail-prose-max-inline\)\)\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*grid-row:\s*2\s*\/\s*-1/s,
    );
  });

  it("styles the tram control as a 2.75rem ink square", () => {
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border:\s*2px\s+solid\s+var\(--color-ink/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border-radius:\s*0/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:hover\s*\{[^}]*color-mix\(\s*in\s+srgb,\s*var\(--color-ink[^)]*\)\s*10%/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:focus-visible\s*\{[^}]*outline:\s*3px\s+solid\s+var\(--focus-color/s,
    );
  });
});
```

In `core/web/test/touch-targets.test.ts`, add to the first test (or a new `it`) after reading detail CSS:

```ts
    const detailCss = readCss("detail.css");
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts test/touch-targets.test.ts`

Expected: FAIL — `DetailActions.astro` missing; CSS selectors missing.

- [ ] **Step 3: Write the component and CSS**

Create `core/web/src/components/DetailActions.astro`:

```astro
---
interface Props {
  zvvHref: string | null;
}

const { zvvHref } = Astro.props;
---

{zvvHref !== null && (
  <aside class="detail-actions">
    <a
      class="detail-actions__zvv"
      href={zvvHref}
      aria-label="Fahrplan (ZVV)"
      title="Fahrplan (ZVV)"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <rect
          x="4"
          y="6"
          width="16"
          height="10"
          rx="1"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        ></rect>
        <path
          d="M8 16v2M16 16v2M4 12h16M12 3v3"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        ></path>
        <circle cx="8" cy="11" r="1" fill="currentColor"></circle>
        <circle cx="16" cy="11" r="1" fill="currentColor"></circle>
      </svg>
    </a>
  </aside>
)}
```

In `core/web/src/styles/theme.css`, after the existing `.page-shell--detail-prose` rule:

```css
.page-shell--detail-prose:has(.detail-actions) {
  max-inline-size: min(
    calc(var(--detail-prose-max-inline) + 1rem + 2.75rem),
    100%
  );
}
```

Keep the unmodified `.page-shell--detail-prose { max-inline-size: min(var(--detail-prose-max-inline), 100%); }` so Rechtliches / Open Data / Quellenverzeichnis stay 48rem.

Append to `core/web/src/styles/detail.css`:

```css
.detail-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  column-gap: 1rem;
}

.detail-hero > .detail-actions {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.detail-actions__zvv {
  align-items: center;
  background: var(--color-paper, #fff);
  border: 2px solid var(--color-ink, #231f20);
  border-radius: 0;
  box-sizing: border-box;
  color: var(--color-ink, #231f20);
  display: inline-flex;
  justify-content: center;
  min-height: 2.75rem;
  min-width: 2.75rem;
  text-decoration: none;
}

.detail-actions__zvv:hover {
  background: color-mix(
    in srgb,
    var(--color-ink, #231f20) 10%,
    var(--color-paper, #fff)
  );
}

.detail-actions__zvv:focus-visible {
  outline: 3px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}

@media (min-width: 54rem) {
  .detail-hero:has(> .detail-actions) {
    grid-template-columns: minmax(0, var(--detail-prose-max-inline)) 2.75rem;
  }

  .detail-hero:has(> .detail-actions) > :not(.detail-actions) {
    grid-column: 1;
  }

  .detail-hero > .detail-actions {
    align-self: start;
    flex-direction: column;
    grid-column: 2;
    grid-row: 2 / -1;
  }
}
```

If `.detail-hero { --card-type: … }` in `liste.css` would be overwritten, do **not** duplicate that custom-property block; only add `display: grid` in `detail.css`. Both files already load on detail pages. If a cascade conflict appears, merge the `--card-type` rule rather than dropping it.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts test/touch-targets.test.ts test/reference-layout.test.ts`

Expected: PASS. `reference-layout` still matches `.page-shell--detail-prose { max-inline-size: min(`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/DetailActions.astro core/web/src/styles/detail.css core/web/src/styles/theme.css core/web/test/detail-zvv.test.ts core/web/test/touch-targets.test.ts
git commit -m "$(cat <<'EOF'
Add a square tram action rail beside detail prose.

EOF
)"
```

---

### Task 4: Wire the three detail pages

**Files:**
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/src/pages/de/aktivitaet/[slug].astro`
- Modify: `core/web/src/pages/de/ressource/[slug].astro`
- Modify: `core/web/test/detail-zvv.test.ts` (built HTML)

**Interfaces:**
- Consumes: `pin` from existing `resolveMapPin(entity, byId, base)`
- Consumes: `title` from existing `titelDe(entity)`
- Consumes: `zvvFahrplanHref`, `DetailActions`
- Produces: `const zvvHref = pin === null ? null : zvvFahrplanHref({ title, lat: pin.lat, lon: pin.lon });` then `<DetailActions zvvHref={zvvHref} />` **immediately after** `<h1>{title}</h1>`
- Mini-instance: `tp_park` (own pin, title `Park`), `ak_woche` (inherits park pin, title `Wöchentlich`), `rs_kueche` (inherits park pin, title `Küche`), `ak_kurs` (no pin)

- [ ] **Step 1: Write the failing HTML tests**

Append to `core/web/test/detail-zvv.test.ts`:

```ts
import {
  cpSync,
  mkdtempSync,
  readFileSync as readBuilt,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";

import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mini,
} from "./helpers/build-harness";
import { zvvFahrplanHref } from "../src/lib/detail/zvv";

describe("detail ZVV rail HTML", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("renders Fahrplan on geolocated pages and skips pages without a pin", () => {
    buildWithSanitizedEnv(mini);

    const parkHref = zvvFahrplanHref({
      title: "Park",
      lat: 47.38,
      lon: 8.54,
    });
    const wocheHref = zvvFahrplanHref({
      title: "Wöchentlich",
      lat: 47.38,
      lon: 8.54,
    });
    const kuecheHref = zvvFahrplanHref({
      title: "Küche",
      lat: 47.38,
      lon: 8.54,
    });

    const park = readBuilt(
      join(clientDist, "de/treffpunkt/park/index.html"),
      "utf8",
    );
    const woche = readBuilt(
      join(clientDist, "de/aktivitaet/woche/index.html"),
      "utf8",
    );
    const kueche = readBuilt(
      join(clientDist, "de/ressource/kueche/index.html"),
      "utf8",
    );
    const kurs = readBuilt(
      join(clientDist, "de/aktivitaet/kurs/index.html"),
      "utf8",
    );

    for (const [html, href] of [
      [park, parkHref],
      [woche, wocheHref],
      [kueche, kuecheHref],
    ] as const) {
      expect(href).not.toBeNull();
      expect(html).toContain('class="detail-actions"');
      expect(html).toContain(`href="${href}"`);
      expect(html).toContain('aria-label="Fahrplan (ZVV)"');
      expect(html).not.toContain('target="_blank"');
    }

    const parkH1 = park.indexOf("<h1>Park</h1>");
    const parkActions = park.indexOf('class="detail-actions"');
    const parkBody = park.indexOf("class=\"detail-prose__beschreibung\"");
    expect(parkH1).toBeGreaterThan(-1);
    expect(parkActions).toBeGreaterThan(parkH1);
    expect(parkBody).toBeGreaterThan(parkActions);

    expect(kurs).not.toContain("detail-actions");
    expect(kurs).not.toContain("Fahrplan (ZVV)");
    expect(park).not.toContain("Anreise (ZVV)");
    expect(park).toContain("www.zvv.ch/de/index.html");
  });

  it("omits Anreise (ZVV) from Zusatzangaben HTML", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-zvv-hide-"));
    try {
      cpSync(mini, dir, { recursive: true });
      writeFileSync(
        join(dir, "data", "treffpunkte", "src-a", "tp_anreise.json"),
        `${JSON.stringify(
          {
            adresse: "Hide Street 1",
            ausserhalb_perimeter: false,
            external_id: "src-a:anreise-1",
            first_seen: "2026-08-28T12:00:00+02:00",
            id: "tp_anreise",
            kategorien: ["meet"],
            lat: 47.39,
            lizenz: "cc0",
            lon: 8.55,
            manuell_bearbeitet: false,
            merkmale: [
              {
                bezeichnung: { de: "Anreise (ZVV)" },
                gruppe: "hinweis",
                werte: [
                  "https://www.zvv.ch/de/fahrplan-und-informationen/fahrplan.html?toname=Hidden",
                ],
              },
            ],
            slug: "anreise",
            source: "src-a",
            source_url: "https://example.org/anreise",
            titel: { de: "Anreise Hide" },
          },
          null,
          2,
        )}\n`,
      );
      buildWithSanitizedEnv(dir);
      const html = readBuilt(
        join(clientDist, "de/treffpunkt/anreise/index.html"),
        "utf8",
      );
      expect(html).toContain('aria-label="Fahrplan (ZVV)"');
      expect(html).not.toContain("Anreise (ZVV)");
      expect(html).not.toContain("<h2>Ausstattung und Angebote</h2>");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
```

Consolidate imports at the top of the file (`join` from `node:path` is already used). Do not duplicate `readFileSync` names — use one import and `join(webRoot, …)` for source reads, `join(clientDist, …)` for built HTML.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts`

Expected: FAIL — built park/woche/kueche HTML has no `.detail-actions`.

- [ ] **Step 3: Wire the pages**

On all three pages, add:

```ts
import DetailActions from "../../../components/DetailActions.astro";
import { zvvFahrplanHref } from "../../../lib/detail/zvv";
```

After `const pin = resolveMapPin(...)`:

```ts
const zvvHref =
  pin === null
    ? null
    : zvvFahrplanHref({ title, lat: pin.lat, lon: pin.lon });
```

Immediately after `<h1>{title}</h1>`:

```astro
          <DetailActions zvvHref={zvvHref} />
```

Do not place the rail after Zusatzangaben. Do not pass the street address.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/detail-zvv.test.ts test/detail.test.ts test/detail-map.test.ts test/touch-targets.test.ts test/reference-layout.test.ts`

Expected: PASS.

Then: `cd core/web && npx biome check src/lib/detail/zvv.ts src/lib/detail/treffpunkt-model.ts src/components/DetailActions.astro src/styles/detail.css src/styles/theme.css src/pages/de/treffpunkt/[slug].astro src/pages/de/aktivitaet/[slug].astro src/pages/de/ressource/[slug].astro test/detail-zvv.test.ts test/detail.test.ts test/touch-targets.test.ts`

Expected: biome clean (fix any format issues before commit).

- [ ] **Step 5: Commit**

```bash
git add core/web/src/pages/de/treffpunkt/[slug].astro core/web/src/pages/de/aktivitaet/[slug].astro core/web/src/pages/de/ressource/[slug].astro core/web/test/detail-zvv.test.ts
git commit -m "$(cat <<'EOF'
Open ZVV Fahrplan from geolocated detail pages.

EOF
)"
```

---

## Spec coverage (self-review)

| Spec | Task |
|---|---|
| Helper `toname` + `tolat`/`tolon`, encoding, empty title | 1 |
| Hide `Anreise (ZVV)` by label, keep other zvv.ch merkmale | 2 |
| Margin rail, 48rem prose, title-aligned, 54rem breakpoint, mobile row under title | 3 |
| Icon-only 2.75rem square, `Fahrplan (ZVV)`, no new tab, no marker-link | 3 |
| All three detail types, pin inherited, no pin → no rail | 4 |
| HTML does not contain `Anreise (ZVV)` | 2 + 4 |
| Pipeline / `resolveMapPin` unchanged | File Map — do not edit |
| Touch target 2.75rem | 3 |
