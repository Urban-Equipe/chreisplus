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
    expect(css).not.toMatch(/\.site-header__group:hover/);
    expect(css).not.toMatch(/\.site-header__group:focus-within/);
  });

  it("keeps nav text in ink and uses type colour only for emphasis", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(css).toContain("--group-color: var(--color-type-aktivitaet)");
    expect(css).toContain(".site-header::after");
    expect(css).toMatch(/border-block-end: 4px solid var\(--group-color\)/);
    expect(css).toMatch(
      /\.site-header__group summary\s*\{[^}]*color:\s*var\(--color-ink/s,
    );
    expect(css).toMatch(
      /\.site-header__links a\s*\{[^}]*color:\s*var\(--color-ink/s,
    );
    expect(css).toMatch(
      /border-block-end: 2px solid var\(--group-color\)/,
    );
    expect(css).toMatch(
      /\.site-header__links a\s*\{[^}]*border-block-end:\s*1px solid var\(--group-color\)/s,
    );
    expect(css).not.toContain("--group-text-color");
    expect(css).not.toMatch(/summary[\s\S]*color:\s*var\(--group-color\)/);
  });

  it("keeps portal navigation as a real desktop grid landmark", () => {
    const component = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(component).toContain('aria-label="Portalnavigation"');
    expect(css).not.toMatch(/\.site-header__nav[\s\S]*display:\s*contents/);
    expect(css).toContain("grid-column: 2 / span 3");
    expect(css).toContain("grid-column: 5");
    expect(css).toContain("grid-template-columns: subgrid");
    expect(css).toContain("repeat(3, minmax(10rem, 1fr))");
    expect(css).toContain("minmax(7rem, 8.5rem)");
  });

  it("covers review hardening for focus, motion, stagger, and breakpoint", () => {
    const css = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");

    expect(css).toContain(".site-header__group summary:focus-visible");
    expect(css).toContain("li:nth-child(6)");
    expect(css).toContain("transition-delay: 175ms");
    expect(css).toContain("max-height: 8rem");
    expect(css).toMatch(/@media \(max-width: 63\.999rem\)/);
    const reducedMotionBlock = css.slice(
      css.indexOf("@media (prefers-reduced-motion: reduce)"),
    );
    const arrowRule = reducedMotionBlock.match(
      /\.site-header__group summary::after\s*\{([^}]*)\}/,
    )?.[1];
    expect(arrowRule).toContain("transition: none");
    expect(arrowRule).not.toContain("transform: none");
    expect(css).toContain(".header-search__page-link");
    expect(css).toMatch(/\.header-search__page-link[\s\S]*inline-flex/);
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
});
