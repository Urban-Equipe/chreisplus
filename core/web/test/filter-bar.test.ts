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
