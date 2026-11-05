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

  it("places the agenda sentence at 136px wide and 112px narrow, with the rail under it", () => {
    expect(css).toMatch(/112px/);
    expect(css).toMatch(/184px/);
    expect(css).toMatch(/136px/);
    expect(css).toMatch(/204px/);
    expect(css).toMatch(
      /\.satz-titel\[data-mount="agenda"\]\s*\{[^}]*margin-top:[^;]*112px/s,
    );
    expect(css).toMatch(
      /\.satz-titel\[data-mount="agenda"\]\s*\{[^}]*margin-bottom:[^;]*184px/s,
    );
    expect(css).toMatch(
      /min-width:\s*64rem\)\s*\{[\s\S]*\.satz-titel\[data-mount="agenda"\]\s*\{[^}]*margin-top:[^;]*136px/s,
    );
    expect(css).toMatch(
      /min-width:\s*64rem\)\s*\{[\s\S]*\.satz-titel\[data-mount="agenda"\]\s*\{[^}]*margin-bottom:[^;]*204px/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(> main > \.satz-titel\[data-mount="agenda"\]\) > \.site-header\s*\{[^}]*margin-block-end:\s*0/s,
    );
  });
});
