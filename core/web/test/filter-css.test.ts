import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("filter.css", () => {
  const css = readFileSync(join(webRoot, "src/styles/filter.css"), "utf8");

  it("keeps the bar sticky and clears scroll padding while it is focused", () => {
    expect(css).toMatch(/\.filter-leiste\s*\{[^}]*position:\s*sticky/s);
    expect(css).toMatch(/\.filter-leiste\s*\{[^}]*bottom:\s*0/s);
    expect(css).toMatch(
      /html:has\(\.filter-leiste\)\s*\{[^}]*scroll-padding-bottom:\s*var\(--filter-leiste\)/s,
    );
    expect(css).toMatch(
      /html:has\(\.filter-leiste :focus\)\s*\{[^}]*scroll-padding-bottom:\s*0/s,
    );
    expect(css).toMatch(
      /@media \(max-width: 63\.999rem\)\s*\{[^}]*html:has\(\.site-menu__toggle\[aria-expanded="true"\]\) \.filter-leiste\s*\{[^}]*visibility:\s*hidden/s,
    );
    expect(css).toMatch(/\.filter-leiste\s*\{[^}]*box-shadow:\s*none/s);
  });

  it("styles the sentence, the sheet, and reduced motion", () => {
    expect(css).toContain("text-wrap: balance");
    expect(css).toContain("2.25rem");
    expect(css).toContain("1.875rem");
    expect(css).toContain("1.5rem");
    expect(css).toContain("760px");
    expect(css).toContain("96px");
    expect(css).toContain("240ms");
    expect(css).toContain("cubic-bezier(0.16, 1, 0.3, 1)");
    expect(css).toMatch(
      /@media \(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*transition:\s*none/s,
    );
    expect(css).toContain("repeat(12");
  });
});
