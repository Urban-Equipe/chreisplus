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
