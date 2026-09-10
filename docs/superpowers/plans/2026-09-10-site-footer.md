# Site Footer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand the existing `SiteFuss` into the locked compact institutional footer and ship first-version `/de/rechtliches/` and `/de/open-data/` pages.

**Architecture:** Keep the single `SiteFuss.astro` mount already present on every page. Partner logos are core-owned assets imported by that component, not instance theme files. Footer CSS moves out of `meldung.css` into `fuss.css` so list/map/agenda get the layout without pulling form styles. Two static Astro pages follow the existing `DetailHead` + `Header` + `SiteFuss` pattern. Sitemap locs are a small `fussLocs` helper, same shape as `meldungLocs`.

**Tech Stack:** Astro 7, TypeScript, Vitest, existing `core/web` build harness (`build(mini)`).

## Global Constraints

- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- Do not invent Impressum address, UID, privacy, cookies, or Haftungsausschluss.
- External links stay same-tab (no `target="_blank"`).
- Do not put partner logos in `instance-*/theme/assets/`.
- Do not modify or commit unrelated dirty files (`.impeccable/`, `DESIGN.md`, `PRODUCT.md`, `AnsichtGlyph.astro`, `AnsichtNav.astro`, Karte/Liste/Agenda WIP, `package-lock.json`).
- German UI copy only, as specified below.

---

## File Map

- `core/web/src/assets/fuss/urban-equipe.png` — Urban Equipe logo (supplied PNG)
- `core/web/src/assets/fuss/stadt-zuerich-sozialdepartement.png` — Stadt Zürich Sozialdepartement logo (supplied PNG)
- `core/web/src/components/SiteFuss.astro` — footer markup; imports `fuss.css` instead of `meldung.css`
- `core/web/src/styles/fuss.css` — footer layout, logo sizes, touch targets
- `core/web/src/styles/meldung.css` — drop `.site-fuss` (forms stay)
- `core/web/src/pages/de/rechtliches/index.astro` — Rechtliches page
- `core/web/src/pages/de/open-data/index.astro` — Open Data page
- `core/web/src/lib/fuss/sitemap.ts` — `fussLocs(base, site)`
- `core/web/src/lib/detail/seo-files.ts` — splice `fussLocs` into sitemap
- `core/web/test/site-fuss.test.ts` — source + CSS contract
- `core/web/test/touch-targets.test.ts` — footer 2.75rem
- `core/web/test/detail.test.ts` — sitemap locs
- `core/web/test/public-forms.test.ts` — built HTML for footer + new pages (reuses existing `build(mini)`)
- `core/web/test/build-diagnosis.test.ts` — sitemap locs in the mini build

---

### Task 1: Footer markup and assets

**Files:**
- Create: `core/web/src/assets/fuss/urban-equipe.png`
- Create: `core/web/src/assets/fuss/stadt-zuerich-sozialdepartement.png`
- Create: `core/web/test/site-fuss.test.ts`
- Modify: `core/web/src/components/SiteFuss.astro`
- Create: `core/web/src/styles/fuss.css` (minimal: keep the current top border so list pages do not lose chrome)
- Modify: `core/web/src/styles/meldung.css` (remove `.site-fuss` at the bottom)

**Interfaces:**
- Consumes: `SiteFuss` prop `base: string` (unchanged)
- Produces: footer DOM with classes `site-fuss`, `site-fuss__bar`, `site-fuss__links`, `site-fuss__end`, `site-fuss__meta`, `site-fuss__sep`, `site-fuss__orgs`, `site-fuss__cc`, `site-fuss__github`, `site-fuss__logo`, `site-fuss__logo--ue`, `site-fuss__logo--stzh`

- [ ] **Step 1: Write the failing source test**

Create `core/web/test/site-fuss.test.ts`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("SiteFuss", () => {
  it("lists page links, licence, GitHub, and partner logos in that order", () => {
    const fuss = readSrc("components/SiteFuss.astro");
    expect(fuss).toContain('aria-label="Seiten"');
    const rechtliches = fuss.indexOf("de/rechtliches/");
    const openData = fuss.indexOf("de/open-data/");
    const quelle = fuss.indexOf("de/quelle-melden/");
    const cc = fuss.indexOf("https://creativecommons.org/licenses/by-sa/4.0/");
    const github = fuss.indexOf("https://github.com/Urban-Equipe/chreisplus");
    const ue = fuss.indexOf("https://urban-equipe.ch");
    const koop = fuss.indexOf("in Kooperation mit");
    const stzh = fuss.indexOf(
      "https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html",
    );
    expect(rechtliches).toBeGreaterThan(-1);
    expect(openData).toBeGreaterThan(rechtliches);
    expect(quelle).toBeGreaterThan(openData);
    expect(cc).toBeGreaterThan(quelle);
    expect(github).toBeGreaterThan(cc);
    expect(ue).toBeGreaterThan(github);
    expect(koop).toBeGreaterThan(ue);
    expect(stzh).toBeGreaterThan(koop);
    expect(fuss).toContain('alt="Urban Equipe"');
    expect(fuss).toContain('alt="Stadt Zürich Sozialdepartement"');
    expect(fuss).toContain('aria-label="GitHub"');
    expect(fuss).not.toContain('target="_blank"');
    expect(fuss).toContain('import "../styles/fuss.css"');
    expect(fuss).not.toContain("meldung.css");
  });

  it("keeps partner logos in core assets, not instance theme", () => {
    expect(
      existsSync(join(webRoot, "src/assets/fuss/urban-equipe.png")),
    ).toBe(true);
    expect(
      existsSync(
        join(webRoot, "src/assets/fuss/stadt-zuerich-sozialdepartement.png"),
      ),
    ).toBe(true);
    expect(readSrc("components/SiteFuss.astro")).not.toContain("theme-assets");
    expect(readSrc("components/SiteFuss.astro")).not.toContain("instance-zuerich");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npx vitest run test/site-fuss.test.ts -v`

Expected: FAIL (`site-fuss.test.ts` cannot find `de/rechtliches/` / assets missing).

- [ ] **Step 3: Copy logos and implement SiteFuss**

Copy the supplied PNGs (conversation attachments / companion files):

```bash
mkdir -p core/web/src/assets/fuss
cp "/Users/lars/.cursor/projects/Users-lars-Sites-chreisplus/assets/UE_logo-61b5b5fb-d310-40cb-9494-4df6de870f10.png" \
  core/web/src/assets/fuss/urban-equipe.png
cp "/Users/lars/.cursor/projects/Users-lars-Sites-chreisplus/assets/logo_stzh_sd_rgb_blau_digital-ec14c521-cb46-430f-8388-dc9b99628c0b.png" \
  core/web/src/assets/fuss/stadt-zuerich-sozialdepartement.png
```

If those paths are missing, copy from `.superpowers/brainstorm/*/content/ue-logo.png` and `stzh-sd.png` instead. Do not use instance theme paths.

Replace `core/web/src/components/SiteFuss.astro` with:

```astro
---
import urbanEquipeLogo from "../assets/fuss/urban-equipe.png";
import stadtZuerichLogo from "../assets/fuss/stadt-zuerich-sozialdepartement.png";
import "../styles/fuss.css";

interface Props {
  base: string;
}

const { base } = Astro.props;
---

<footer class="site-fuss">
  <div class="site-fuss__bar">
    <nav class="site-fuss__links" aria-label="Seiten">
      <a href={`${base}de/rechtliches/`}>Rechtliches</a>
      <a href={`${base}de/open-data/`}>Open Data</a>
      <a href={`${base}de/quelle-melden/`}>Fehlende Quelle melden?</a>
    </nav>
    <div class="site-fuss__end">
      <div class="site-fuss__meta">
        <a
          class="site-fuss__cc"
          href="https://creativecommons.org/licenses/by-sa/4.0/"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <circle
              cx="12"
              cy="12"
              r="11"
              fill="none"
              stroke="currentColor"
              stroke-width="2"></circle>
            <text
              x="12"
              y="16"
              text-anchor="middle"
              fill="currentColor"
              font-size="8"
              font-weight="700">CC</text>
          </svg>
          BY-SA 4.0
        </a>
        <a
          class="site-fuss__github"
          href="https://github.com/Urban-Equipe/chreisplus"
          aria-label="GitHub"
        >
          <svg
            viewBox="0 0 16 16"
            width="18"
            height="18"
            aria-hidden="true"
            focusable="false"
          >
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8"
            ></path>
          </svg>
        </a>
      </div>
      <span class="site-fuss__sep" aria-hidden="true">·</span>
      <div class="site-fuss__orgs">
        <a href="https://urban-equipe.ch">
          <img
            class="site-fuss__logo site-fuss__logo--ue"
            src={urbanEquipeLogo.src}
            alt="Urban Equipe"
            width={urbanEquipeLogo.width}
            height={urbanEquipeLogo.height}
          />
        </a>
        <span class="site-fuss__koop">in Kooperation mit</span>
        <a
          href="https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html"
        >
          <img
            class="site-fuss__logo site-fuss__logo--stzh"
            src={stadtZuerichLogo.src}
            alt="Stadt Zürich Sozialdepartement"
            width={stadtZuerichLogo.width}
            height={stadtZuerichLogo.height}
          />
        </a>
      </div>
    </div>
  </div>
</footer>
```

Create `core/web/src/styles/fuss.css` with the existing border so chrome does not disappear before Task 2:

```css
.site-fuss {
  border-block-start: 1px solid
    color-mix(in srgb, var(--color-ink, #231f20) 24%, transparent);
  margin-block-start: 2rem;
  padding-block-start: 1rem;
}
```

Delete the `.site-fuss { ... }` rule at the bottom of `core/web/src/styles/meldung.css`. Leave all form rules in place.

- [ ] **Step 4: Run the test and make sure it passes**

Run: `cd core/web && npx vitest run test/site-fuss.test.ts -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/assets/fuss/urban-equipe.png \
  core/web/src/assets/fuss/stadt-zuerich-sozialdepartement.png \
  core/web/src/components/SiteFuss.astro \
  core/web/src/styles/fuss.css \
  core/web/src/styles/meldung.css \
  core/web/test/site-fuss.test.ts
git commit -m "$(cat <<'EOF'
feat(web): expand SiteFuss with partners, licence, and page links

EOF
)"
```

---

### Task 2: Footer layout CSS and touch targets

**Files:**
- Modify: `core/web/src/styles/fuss.css`
- Modify: `core/web/test/site-fuss.test.ts`
- Modify: `core/web/test/touch-targets.test.ts`

**Interfaces:**
- Consumes: classes from Task 1
- Produces: desktop split at `min-width: 64rem`; mobile stack + center at `max-width: 63.999rem`; UE logo `height: 44px`; Stadt logo `height: 48px`; mobile block gap `1.75rem`; footer controls `min-height`/`min-width` `2.75rem`

- [ ] **Step 1: Write the failing CSS tests**

Append to `core/web/test/site-fuss.test.ts`:

```ts
  it("splits links left and the rest right on desktop, centers three blocks on mobile", () => {
    const css = readSrc("styles/fuss.css");
    expect(css).toMatch(
      /\.site-fuss__end\s*\{[^}]*margin-inline-start:\s*auto/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.site-fuss__bar\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.site-fuss__bar\s*\{[^}]*align-items:\s*center/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*gap:\s*1\.75rem/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.site-fuss__sep\s*\{[^}]*display:\s*none/s,
    );
    expect(css).toMatch(
      /\.site-fuss__logo--ue\s*\{[^}]*height:\s*44px/s,
    );
    expect(css).toMatch(
      /\.site-fuss__logo--stzh\s*\{[^}]*height:\s*48px/s,
    );
  });
```

Append to `core/web/test/touch-targets.test.ts` inside the existing `describe`:

```ts
  it("keeps footer links and icon controls at 2.75rem minimum", () => {
    const fussCss = readCss("fuss.css");
    expect(fussCss).toMatch(
      /\.site-fuss__links a,\s*\.site-fuss__cc,\s*\.site-fuss__github,\s*\.site-fuss__orgs a\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(fussCss).toMatch(
      /\.site-fuss__links a,\s*\.site-fuss__cc,\s*\.site-fuss__github,\s*\.site-fuss__orgs a\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/site-fuss.test.ts test/touch-targets.test.ts -v`

Expected: FAIL on the new assertions (`margin-inline-start` / `2.75rem` missing).

- [ ] **Step 3: Write fuss.css**

Replace `core/web/src/styles/fuss.css` with:

```css
.site-fuss {
  border-block-start: 1px solid
    color-mix(in srgb, var(--color-ink, #231f20) 24%, transparent);
  margin-block-start: 2rem;
  padding-block: 1rem 0.25rem;
}

.site-fuss__bar,
.site-fuss__links,
.site-fuss__end,
.site-fuss__meta,
.site-fuss__orgs {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
}

.site-fuss__bar {
  gap: 0.55rem 1.1rem;
}

.site-fuss__links {
  gap: 0.85rem;
}

.site-fuss__end {
  gap: 0.75rem 0.95rem;
  justify-content: flex-end;
  margin-inline-start: auto;
}

.site-fuss__meta,
.site-fuss__orgs {
  gap: 0.55rem 0.75rem;
}

.site-fuss__sep {
  color: var(--color-muted, #a7a5a6);
}

.site-fuss__links a,
.site-fuss__cc,
.site-fuss__github,
.site-fuss__orgs a {
  align-items: center;
  box-sizing: border-box;
  display: inline-flex;
  min-height: 2.75rem;
  min-width: 2.75rem;
}

.site-fuss__cc {
  background: var(--color-ink, #231f20);
  border-radius: 2px;
  color: var(--color-paper, #fff);
  font-size: 0.62rem;
  font-weight: 700;
  gap: 0.3rem;
  letter-spacing: 0.02em;
  padding-inline: 0.4rem;
  text-decoration: none;
}

.site-fuss__github {
  color: var(--color-ink, #231f20);
  justify-content: center;
}

.site-fuss__logo {
  display: block;
  width: auto;
}

.site-fuss__logo--ue {
  height: 44px;
}

.site-fuss__logo--stzh {
  height: 48px;
}

.site-fuss__koop {
  font-size: 0.7rem;
  white-space: nowrap;
}

@media (max-width: 63.999rem) {
  .site-fuss__bar {
    align-items: center;
    flex-direction: column;
    gap: 1.75rem;
  }

  .site-fuss__links {
    justify-content: center;
    text-align: center;
  }

  .site-fuss__end {
    align-items: center;
    flex-direction: column;
    gap: 1.75rem;
    justify-content: center;
    margin-inline-start: 0;
  }

  .site-fuss__meta,
  .site-fuss__orgs {
    justify-content: center;
  }

  .site-fuss__sep {
    display: none;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/site-fuss.test.ts test/touch-targets.test.ts -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/styles/fuss.css \
  core/web/test/site-fuss.test.ts \
  core/web/test/touch-targets.test.ts
git commit -m "$(cat <<'EOF'
feat(web): lay out SiteFuss as a compact content-width split

EOF
)"
```

---

### Task 3: Rechtliches and Open Data pages

**Files:**
- Create: `core/web/src/pages/de/rechtliches/index.astro`
- Create: `core/web/src/pages/de/open-data/index.astro`
- Modify: `core/web/test/public-forms.test.ts`

**Interfaces:**
- Consumes: `SiteFuss`, `Header`, `DetailHead`, `ThemeStyles`, `canonicalUrl`, `parseSiteOrigin`, `LICENSE_SCOPE`, `exportManifest`, `exportHref`, `loadKategorien`, `loadQuartiere`, `resolveInstanceDir`
- Produces: prerendered `/de/rechtliches/` and `/de/open-data/` with `h1` Rechtliches / Open Data, `class="page-shell page-shell--detail-prose"`, `lang="de"`, indexable `WebPage` JSON-LD

- [ ] **Step 1: Write the failing build assertions**

In `core/web/test/public-forms.test.ts`, inside the existing detail-page loop, immediately after `expect(html).toContain('href="/de/quelle-melden/"');` add:

```ts
      expect(html).toContain('href="/de/rechtliches/"');
      expect(html).toContain('href="/de/open-data/"');
      expect(html).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
      expect(html).toContain("https://github.com/Urban-Equipe/chreisplus");
      expect(html).toContain('alt="Urban Equipe"');
      expect(html).toContain('alt="Stadt Zürich Sozialdepartement"');
      expect(html).toContain(
        "https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html",
      );
```

After the `quelle` file assertions (still before the danke/fehler loop), add:

```ts
    const rechtlichesPath = join(clientDist, "de", "rechtliches", "index.html");
    expect(existsSync(rechtlichesPath)).toBe(true);
    const rechtliches = readFileSync(rechtlichesPath, "utf8");
    expect(rechtliches).toContain("<h1>Rechtliches</h1>");
    expect(rechtliches).toContain('class="page-shell page-shell--detail-prose"');
    expect(rechtliches).toContain("https://urban-equipe.ch");
    expect(rechtliches).toContain(
      "https://github.com/Urban-Equipe/chreisplus/blob/main/LICENSE",
    );
    expect(rechtliches).toContain('href="/de/open-data/"');
    expect(rechtliches).not.toContain("Datenschutzerklärung");
    expect(rechtliches).not.toContain("Impressum");

    const openDataPath = join(clientDist, "de", "open-data", "index.html");
    expect(existsSync(openDataPath)).toBe(true);
    const openData = readFileSync(openDataPath, "utf8");
    expect(openData).toContain("<h1>Open Data</h1>");
    expect(openData).toContain("Chreis+");
    expect(openData).toContain(
      "Diese Datei enthält von Chreis+ erhobene und aufbereitete Daten",
    );
    expect(openData).toContain("/export/treffpunkte.geojson");
    expect(openData).toContain("/export/aktivitaeten.ics");
    expect(openData).toContain("/export/lizenz.txt");
    expect(openData).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core/web && npx vitest run test/public-forms.test.ts -v`

Expected: FAIL (`de/rechtliches/index.html` missing). Timeout is already `BUILD_TEST_TIMEOUT`.

- [ ] **Step 3: Create the pages**

Create `core/web/src/pages/de/rechtliches/index.astro`:

```astro
---
import DetailHead from "../../../components/DetailHead.astro";
import Header from "../../../components/Header.astro";
import SiteFuss from "../../../components/SiteFuss.astro";
import ThemeStyles from "../../../components/ThemeStyles.astro";
import { canonicalUrl } from "../../../lib/detail/paths";
import { parseSiteOrigin } from "../../../lib/detail/site";
import "../../../styles/theme.css";

const base = import.meta.env.BASE_URL;
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const canonical = canonicalUrl(`${base}de/rechtliches/`, site);
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": canonical,
  url: canonical,
  name: "Rechtliches",
};
---

<!doctype html>
<html lang="de">
  <head>
    <DetailHead
      title="Rechtliches"
      description="Betreiber, Kooperation und Lizenzen von Chreisplus."
      canonical={canonical}
      jsonLd={jsonLd}
    />
    <ThemeStyles />
  </head>
  <body>
    <main class="page-shell page-shell--detail-prose">
      <Header base={base} activeType={null} />
      <h1>Rechtliches</h1>
      <p>
        Chreisplus wird betrieben von
        <a href="https://urban-equipe.ch">Urban Equipe</a>.
      </p>
      <p>
        Das Angebot entsteht in Kooperation mit dem
        <a
          href="https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html"
        >
          Stadt Zürich Sozialdepartement
        </a>.
      </p>
      <p>
        Die Software steht unter der
        <a
          href="https://github.com/Urban-Equipe/chreisplus/blob/main/LICENSE"
        >
          Apache License 2.0
        </a>.
      </p>
      <p>
        Die veröffentlichten Daten stehen unter CC BY-SA 4.0. Details und
        Downloads: <a href={`${base}de/open-data/`}>Open Data</a>.
      </p>
      <SiteFuss base={base} />
    </main>
  </body>
</html>
```

Create `core/web/src/pages/de/open-data/index.astro`:

```astro
---
import DetailHead from "../../../components/DetailHead.astro";
import Header from "../../../components/Header.astro";
import SiteFuss from "../../../components/SiteFuss.astro";
import ThemeStyles from "../../../components/ThemeStyles.astro";
import { canonicalUrl } from "../../../lib/detail/paths";
import { parseSiteOrigin } from "../../../lib/detail/site";
import { LICENSE_SCOPE } from "../../../lib/export/constants";
import { exportHref, exportManifest } from "../../../lib/export/build";
import { loadKategorien, loadQuartiere } from "../../../lib/export/load-config";
import { resolveInstanceDir } from "../../../lib/paths";
import "../../../styles/theme.css";

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const kategorien = loadKategorien(instanceDir);
const quartiere = loadQuartiere(instanceDir);
const exportLinks = exportManifest(kategorien, quartiere);
const geojsonLinks = exportLinks.filter((l) => l.group === "geojson");
const kalenderLinks = exportLinks.filter((l) => l.group === "kalender");
const lizenzLinks = exportLinks.filter((l) => l.group === "lizenz");
const base = import.meta.env.BASE_URL;
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const canonical = canonicalUrl(`${base}de/open-data/`, site);
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": canonical,
  url: canonical,
  name: "Open Data",
};

function fileLabel(relPath: string): string {
  return relPath.replace(/^export\//, "");
}
---

<!doctype html>
<html lang="de">
  <head>
    <DetailHead
      title="Open Data"
      description="Datenexporte von Chreisplus unter CC BY-SA 4.0."
      canonical={canonical}
      jsonLd={jsonLd}
    />
    <ThemeStyles />
  </head>
  <body>
    <main class="page-shell page-shell--detail-prose">
      <Header base={base} activeType={null} />
      <h1>Open Data</h1>
      <p>
        Die von Chreis+ veröffentlichten Daten (GeoJSON, Kalender-ICS,
        lizenz.txt) stehen unter der Lizenz Creative Commons
        Attribution-ShareAlike 4.0 International (CC BY-SA 4.0).
      </p>
      <p>Namensnennung: Chreis+.</p>
      <p>{LICENSE_SCOPE}</p>
      <p>
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">
          CC BY-SA 4.0
        </a>
      </p>
      <h2>Dateien</h2>
      <p>GeoJSON</p>
      <ul>
        {geojsonLinks.map((link) => (
          <li>
            <a href={exportHref(base, link.relPath)}>{fileLabel(link.relPath)}</a>
          </li>
        ))}
      </ul>
      <p>Kalender</p>
      <ul>
        {kalenderLinks.map((link) => (
          <li>
            <a href={exportHref(base, link.relPath)}>{fileLabel(link.relPath)}</a>
          </li>
        ))}
      </ul>
      <p>Lizenz</p>
      <ul>
        {lizenzLinks.map((link) => (
          <li>
            <a href={exportHref(base, link.relPath)}>{fileLabel(link.relPath)}</a>
          </li>
        ))}
      </ul>
      <SiteFuss base={base} />
    </main>
  </body>
</html>
```

Do not import `diagnose.css`. Do not add `noindex`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd core/web && npx vitest run test/public-forms.test.ts -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/pages/de/rechtliches/index.astro \
  core/web/src/pages/de/open-data/index.astro \
  core/web/test/public-forms.test.ts
git commit -m "$(cat <<'EOF'
feat(web): add Rechtliches and Open Data pages

EOF
)"
```

---

### Task 4: Sitemap locs

**Files:**
- Create: `core/web/src/lib/fuss/sitemap.ts`
- Modify: `core/web/src/lib/detail/seo-files.ts`
- Modify: `core/web/test/detail.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/public-forms.test.ts`

**Interfaces:**
- Consumes: `canonicalUrl(path, site)` from `core/web/src/lib/detail/paths.ts`
- Produces: `fussLocs(base: string, site: string | null): string[]` returning Rechtliches then Open Data

- [ ] **Step 1: Write the failing sitemap tests**

Create `core/web/test/fuss-sitemap.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { fussLocs } from "../src/lib/fuss/sitemap";

describe("fussLocs", () => {
  it("lists Rechtliches and Open Data with trailing slashes", () => {
    expect(fussLocs("/", "https://chreisplus.test")).toEqual([
      "https://chreisplus.test/de/rechtliches/",
      "https://chreisplus.test/de/open-data/",
    ]);
    expect(fussLocs("/portal/", null)).toEqual([
      "/portal/de/rechtliches/",
      "/portal/de/open-data/",
    ]);
  });
});
```

In `core/web/test/detail.test.ts`, in the `sorts entity locs by type then slug` expected array, insert after `"/de/quelle-melden/"`:

```ts
      "/de/rechtliches/",
      "/de/open-data/",
```

In `core/web/test/build-diagnosis.test.ts`, next to the existing `expect(sitemap).toContain("/de/quelle-melden/</loc>");` add:

```ts
    expect(sitemap).toContain("/de/rechtliches/</loc>");
    expect(sitemap).toContain("/de/open-data/</loc>");
```

In `core/web/test/public-forms.test.ts`, next to `expect(sitemap).toContain("<loc>/de/quelle-melden/</loc>");` add:

```ts
    expect(sitemap).toContain("<loc>/de/rechtliches/</loc>");
    expect(sitemap).toContain("<loc>/de/open-data/</loc>");
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npx vitest run test/fuss-sitemap.test.ts test/detail.test.ts -v`

Expected: FAIL (`Cannot find module '../src/lib/fuss/sitemap'` and/or missing locs in the exact array).

- [ ] **Step 3: Implement fussLocs and wire seo-files**

Create `core/web/src/lib/fuss/sitemap.ts`:

```ts
import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function fussLocs(base: string, site: string | null): string[] {
  const prefix = basePrefix(base);
  return [
    canonicalUrl(`${prefix}de/rechtliches/`, site),
    canonicalUrl(`${prefix}de/open-data/`, site),
  ];
}
```

In `core/web/src/lib/detail/seo-files.ts`, add:

```ts
import { fussLocs } from "../fuss/sitemap";
```

and in the `locs` array, immediately after `...meldungLocs(base, site),`:

```ts
    ...fussLocs(base, site),
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npx vitest run test/fuss-sitemap.test.ts test/detail.test.ts test/public-forms.test.ts test/build-diagnosis.test.ts test/site-fuss.test.ts test/touch-targets.test.ts -v`

Expected: PASS.

Then: `cd core/web && npm run typecheck`

Expected: PASS.

Then: `cd core/web && npm test`

Expected: PASS. Do not commit unrelated dirty files if they make tests fail; leave them unstaged. If a pre-existing dirty Karte/Ansicht file fails typecheck, do not “fix” it in this slice — stay on the files listed in this plan.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/fuss/sitemap.ts \
  core/web/src/lib/detail/seo-files.ts \
  core/web/test/fuss-sitemap.test.ts \
  core/web/test/detail.test.ts \
  core/web/test/build-diagnosis.test.ts \
  core/web/test/public-forms.test.ts
git commit -m "$(cat <<'EOF'
feat(web): list Rechtliches and Open Data in the sitemap

EOF
)"
```

---

## Spec coverage

| Spec § | Task |
|---|---|
| 4.1 content + order + URLs | 1 |
| 4.2 desktop/mobile layout | 2 |
| 4.3 logo sizes | 2 |
| 4.4 core assets | 1 |
| 4.5 a11y, same-tab, 44px | 1 + 2 |
| 5.1 Rechtliches | 3 |
| 5.2 Open Data + exportManifest | 3 |
| 6 sitemap | 4 |
| 7 visual language | 2 |
| 8 acceptance | 1–4 + `npm test` in Task 4 |
