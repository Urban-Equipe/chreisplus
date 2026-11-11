import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("LogoMark and reference header", () => {
  it("renders layered logo tokens and reference header structure", () => {
    const logo = readFileSync(
      join(webRoot, "src/components/LogoMark.astro"),
      "utf8",
    );
    const header = readFileSync(
      join(webRoot, "src/components/Header.astro"),
      "utf8",
    );

    expect(logo).toContain("<img");
    expect(logo).toContain('alt=""');
    expect(logo).toContain("logo-mark--fallback");
    expect(logo).toContain("chreisplus");
    expect(logo).not.toContain("--logo-accent");
    expect(logo).not.toContain("logo-mark__face");
    expect(header).not.toContain('name="site-kopf-nav"');
    const positions = [
      header.indexOf("<LogoMark"),
      header.indexOf('"header-search"'),
      header.indexOf("Aktivitäten"),
      header.indexOf("Treffpunkte"),
      header.indexOf("Ressourcen"),
    ];
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(header).toContain('class="header-search__toggle"');
    expect(header).toContain('aria-controls="site-search-panel"');
    expect(header).toContain("header-search--open");
    expect(header).toContain("<SiteSuche");
    expect(header).not.toContain("Zur Suchseite");
    expect(header).not.toContain('<details class="header-search"');
  });
});
