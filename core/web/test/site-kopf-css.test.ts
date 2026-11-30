import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("SiteKopf and card-list markup", () => {
  it("uses native details state without a stale is-open class", () => {
    const component = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(component).not.toContain("is-open");
    expect(component).not.toContain('name="site-kopf-nav"');
    expect(component).toContain("site-header__group");
    expect(css).toContain(".site-header");
    expect(css).not.toMatch(/\.site-header__group:hover\s*\{/);
    expect(css).not.toMatch(/\.site-header__group:focus-within/);
  });

  it("keeps nav text in ink and uses type colour only for emphasis", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(css).toContain("--group-color: var(--color-type-aktivitaet)");
    expect(css).toContain(".site-header__rule");
    expect(css).toMatch(
      /\.site-header__group::before\s*\{[^}]*height:\s*10px/s,
    );
    expect(css).toMatch(
      /\.site-header__group::before\s*\{[^}]*transform:\s*scaleY\(0\.4\)/s,
    );
    expect(css).toMatch(
      /\.site-header__group::before\s*\{[^}]*transform-origin:\s*bottom/s,
    );
    expect(css).toMatch(
      /\.site-header__group::before\s*\{[^}]*top:\s*calc\(100% - 7px\)/s,
    );
    expect(css).toMatch(
      /\.site-header__group:hover::before\s*\{[^}]*transform:\s*scaleY\(1\)/s,
    );
    expect(css).toMatch(
      /\.site-header__group:focus-visible::before,\s*\.site-header__group--current::before\s*\{[^}]*transform:\s*scaleY\(1\)/s,
    );
    expect(css).toMatch(/\.site-header__group\s*\{[^}]*font-size:\s*1\.5rem/s);
    expect(css).toMatch(
      /\.site-header__group\s*\{[^}]*color:\s*var\(--color-ink/s,
    );
    expect(css).toMatch(
      /\.site-header__arrow\s*\{[^}]*color:\s*var\(--color-ink/s,
    );
    expect(css).toMatch(
      /\.site-header__group \.site-header__arrow\s*\{[^}]*transform:\s*rotate\(-90deg\)/s,
    );
    expect(css).not.toContain("--group-text-color");
    expect(css).not.toMatch(
      /\.site-header__group\s*\{[^}]*color:\s*var\(--group-color\)/s,
    );
    expect(css).not.toContain(".site-header__links");
  });

  it("keeps portal navigation as a real desktop grid landmark", () => {
    const component = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(component).toContain('aria-label="Portalnavigation"');
    expect(css).not.toMatch(/\.site-header__nav[\s\S]*display:\s*contents/);
    expect(css).toContain("padding-block-end: 0");
    expect(css).toContain("margin-block-end: 1px");
    expect(css).not.toContain("overflow-clip-margin: 1px");
    expect(css).toContain("grid-column: 2 / span 3");
    expect(css).toContain("grid-column: 5");
    expect(css).toContain("grid-template-columns: subgrid");
    expect(css).toContain("repeat(3, minmax(10rem, 1fr))");
    expect(css).toContain("minmax(7rem, 8.5rem)");
  });

  it("covers review hardening for focus, motion, stagger, and breakpoint", () => {
    const component = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(css).toContain(".site-header__group:focus-visible");
    expect(css).not.toContain("li:nth-child(6)");
    expect(css).not.toContain(".site-header__group:not([open])");
    expect(css).toContain("::details-content");
    expect(css).toMatch(
      /@media \(max-width: 63\.999rem\)[\s\S]*\.site-header__rule\s*\{[^}]*display:\s*none/,
    );
    const reducedMotionBlock = css.slice(
      css.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    expect(reducedMotionBlock).not.toContain(".site-header__links li");
    expect(reducedMotionBlock).toContain("transition: none");
    expect(reducedMotionBlock).not.toContain("site-header-arrow-bounce");
    expect(css).toContain("@keyframes site-header-arrow-bounce");
    expect(css).toContain(
      "(hover: hover) and (prefers-reduced-motion: no-preference)",
    );
    expect(css).toContain(
      ".site-header__group:hover .site-header__arrow-nudge",
    );
    expect(css).toContain("translateX(-0.5rem)");
    expect(css).toContain("translateX(-0.25rem)");
    expect(css).toMatch(
      /\.site-menu__bars span\s*\{[^}]*background:\s*currentColor/,
    );
    expect(css).not.toMatch(/\.site-menu__bars span\s*\{[^}]*--color-type-/);
    expect(component).toContain('type="button"');
    expect(component).toContain('aria-expanded="false"');
    expect(component).toContain('aria-controls="site-menu-panel"');
    expect(component).not.toContain('type="checkbox"');
    expect(css).toContain(
      '.site-menu__toggle[aria-expanded="true"] ~ .site-menu__panel',
    );
    expect(css).toContain("150% at");
    expect(css).toContain("translateY(24px)");
    expect(css).toContain("width: 8.5rem");
    expect(component).toContain('class="site-menu__tools"');
    expect(component).not.toContain("Zur Suchseite");
    expect(css).not.toContain(".header-search__page-link");
    expect(css).toMatch(
      /@media \(max-width: 63\.999rem\)[\s\S]*position:\s*fixed/,
    );
    expect(css).toMatch(
      /\.site-menu__panel \.site-header__nav\s*\{[^}]*margin-block-start:\s*auto/,
    );
    expect(css).toMatch(
      /\.site-menu__panel \.kreis-switch__toggle\s*\{[^}]*display:\s*none/,
    );
    expect(css).toMatch(
      /\.site-menu__panel \.kreis-switch::details-content\s*\{[^}]*content-visibility:\s*visible/,
    );
    expect(component).not.toContain("checked={searchFormId");
    expect(css).toMatch(
      /\.site-header--suche\s+\.site-menu__toggle\[aria-expanded="false"\]\s+~\s+\.site-menu__panel/,
    );
  });

  it("places the search-page band in the header flow", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");
    const page = readFileSync(
      join(webRoot, "src/pages/de/suche/index.astro"),
      "utf8",
    );

    expect(page).toContain('class="suche-scroll"');
    expect(css).toMatch(
      /\.site-header--suche \.header-search--open \.header-search__panel\s*\{[^}]*position:\s*static/s,
    );
  });

  it("paints the sticky header through the notch safe area", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");
    const head = readFileSync(
      join(webRoot, "src/components/DetailHead.astro"),
      "utf8",
    );

    expect(head).toContain("viewport-fit=cover");
    expect(css).toMatch(
      /\.site-header\s*\{[^}]*padding-block:\s*calc\(0\.75rem \+ env\(safe-area-inset-top, 0px\)\) 0/s,
    );
    // The paper is the header box's own, edge to edge (Safari 26 status bar).
    expect(css).toMatch(
      /\.site-header\s*\{[^}]*background:\s*var\(--color-paper, #fff\);[^}]*margin-inline:\s*calc\(50% - 50vw/s,
    );
    expect(css).not.toMatch(/\.site-header::before/);
    expect(css).not.toContain("site-header--concealed");
    expect(css).toMatch(
      /\.site-header--overlay\s*\{[^}]*box-shadow:\s*0 0 6px rgb\(0 0 0 \/ 0\.15\)/s,
    );
    expect(css).toMatch(
      /\.site-menu__panel\s*\{[^}]*padding-inline-start:\s*max\(\s*var\(--menu-inline\),\s*env\(safe-area-inset-left, 0px\)\s*\);[^}]*padding-inline-end:\s*max\(\s*var\(--menu-inline\),\s*env\(safe-area-inset-right, 0px\)\s*\)/s,
    );
  });

  it("scopes the mobile single-column layout to the entry card list", () => {
    const component = readFileSync(
      join(webRoot, "src/components/ListeSeite.astro"),
      "utf8",
    );
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");

    expect(component).toContain('<ul class="eintrags-liste">');
    expect(css).toContain(".eintrags-liste");
    expect(css).not.toMatch(/\bmain\s*>\s*ul\b/);
  });

  it("shows the Abo bell in the header only below 64rem", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");
    const filter = readFileSync(join(webRoot, "src/styles/filter.css"), "utf8");
    expect(css).toMatch(/\.site-header__abo\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(
      /@media \(max-width:\s*63\.999rem\)[\s\S]*\.site-header__abo\s*\{[^}]*display:\s*inline-flex[^}]*grid-column:\s*2/s,
    );
    expect(filter).toMatch(
      /@media \(max-width:\s*63\.999rem\)\s*\{\s*\.satz-kopf__abo\s*\{\s*display:\s*none/s,
    );
  });
});
