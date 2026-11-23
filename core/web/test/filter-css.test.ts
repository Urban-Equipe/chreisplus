import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("filter.css", () => {
  const css = readFileSync(join(webRoot, "src/styles/filter.css"), "utf8");

  it("draws the design down-arrow on the sentence", () => {
    const satz = readFileSync(
      join(webRoot, "src/components/SatzTitel.astro"),
      "utf8",
    );
    expect(satz).toContain('d="M6 1v11 M1.5 7.5 6 12l4.5-4.5"');
    expect(satz).toContain('stroke-width="2.4"');
    expect(satz).toContain('stroke-linecap="square"');
    expect(css).toMatch(/\.satz-titel__pfeil\s*\{[^}]*height:\s*0\.6em/s);
  });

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

  it("sets Filter and Anzeigen in Black uppercase with the badge inside the button", () => {
    expect(css).toMatch(
      /\.filter-leiste__oeffnen,\s*\n\s*\.filter-blatt__anzeigen\s*\{[^}]*font-size:\s*0\.875rem/s,
    );
    expect(css).toMatch(
      /\.filter-leiste__oeffnen,\s*\n\s*\.filter-blatt__anzeigen\s*\{[^}]*font-weight:\s*900/s,
    );
    expect(css).toMatch(
      /\.filter-leiste__oeffnen,\s*\n\s*\.filter-blatt__anzeigen\s*\{[^}]*text-transform:\s*uppercase/s,
    );
    const badge = css.match(/\.filter-leiste__badge\s*\{[^}]*\}/s)?.[0] ?? "";
    expect(badge).toContain("width: 24px");
    expect(badge).toContain("border: 2px solid");
    expect(badge).not.toContain("position: absolute");
    const blatt = readFileSync(
      join(webRoot, "src/components/FilterBlatt.astro"),
      "utf8",
    );
    expect(blatt).toContain('<h2 class="filter-blatt__titel">Filter</h2>');
    expect(css).toMatch(/\.filter-blatt__titel\s*\{[^}]*font-size:\s*1\.5rem/s);
    expect(css).toMatch(/\.filter-blatt__titel\s*\{[^}]*font-weight:\s*900/s);
    expect(css).toMatch(
      /\.filter-blatt__titel\s*\{[^}]*text-transform:\s*uppercase/s,
    );
    expect(css).toMatch(
      /\.filter-blatt__abschnitt legend,\s*\.filter-blatt__quartiere legend\s*\{[^}]*display:\s*block/s,
    );
  });

  it("puts the category icon in the circle and the name underneath", () => {
    expect(css).toMatch(
      /\.filter-blatt__kat\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(css).toMatch(
      /\.filter-blatt__punkt\s*\{[^}]*color:\s*var\(--color-ink/s,
    );
    expect(css).toMatch(
      /\.filter-blatt__glyph\s*\{[^}]*background-color:\s*currentColor/s,
    );
    const blatt = readFileSync(
      join(webRoot, "src/components/FilterBlatt.astro"),
      "utf8",
    );
    expect(blatt).toContain("filter-blatt__glyph");
    expect(blatt).toContain("resolveConfiguredIconSrc");
  });

  it("draws a 2.75rem close control on the sheet", () => {
    expect(css).toMatch(
      /\.filter-blatt__schliessen\s*\{[^}]*width:\s*2\.75rem/s,
    );
    expect(css).toMatch(
      /\.filter-blatt__schliessen\s*\{[^}]*height:\s*2\.75rem/s,
    );
    expect(css).toMatch(
      /\.filter-blatt__schliessen\s*\{[^}]*border:\s*2px solid var\(--color-ink/s,
    );
    const astro = readFileSync(
      join(webRoot, "src/components/FilterBlatt.astro"),
      "utf8",
    );
    const client = readFileSync(
      join(webRoot, "src/scripts/filter-blatt-client.ts"),
      "utf8",
    );
    expect(astro).toContain('aria-label="Filter schliessen"');
    expect(client).toContain("dialog.close()");
    expect(client).toContain("event.target === dialog");
  });

  it("keeps the page still when the sheet opens and leaves the anchor without JS", () => {
    const client = readFileSync(
      join(webRoot, "src/scripts/filter-blatt-client.ts"),
      "utf8",
    );
    const leiste = readFileSync(
      join(webRoot, "src/components/FilterLeiste.astro"),
      "utf8",
    );
    const satz = readFileSync(
      join(webRoot, "src/components/SatzTitel.astro"),
      "utf8",
    );
    expect(client).toContain(
      "a[href='#filter-blatt'], a[href$='#filter-blatt']",
    );
    expect(client).toContain("event.preventDefault()");
    expect(client).toContain("scrollTo(0, scrollY)");
    expect(leiste).toContain('href="#filter-blatt"');
    expect(satz).toContain('href="#filter-blatt"');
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
    expect(css).toMatch(
      /\.filter-blatt__kreise\s*\{[^}]*repeat\(6,\s*minmax\(0,\s*1fr\)\)/s,
    );
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)\s*\{[^}]*\.filter-blatt__kreise\s*\{[^}]*repeat\(12/s,
    );
  });

  it("places the agenda sentence at 136px wide and 112px narrow, with the rail under it", () => {
    expect(css).toMatch(/112px/);
    expect(css).toMatch(/184px/);
    expect(css).toMatch(/136px/);
    expect(css).toMatch(/204px/);
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="agenda"\]\s*\{[^}]*margin-top:[^;]*112px/s,
    );
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="agenda"\]\s*\{[^}]*margin-bottom:[^;]*184px/s,
    );
    expect(css).toMatch(
      /min-width:\s*64rem\)\s*\{[\s\S]*\.satz-kopf\[data-mount="agenda"\]\s*\{[^}]*margin-top:[^;]*136px/s,
    );
    expect(css).toMatch(
      /min-width:\s*64rem\)\s*\{[\s\S]*\.satz-kopf\[data-mount="agenda"\]\s*\{[^}]*margin-bottom:[^;]*204px/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(> main > \.satz-kopf\[data-mount="agenda"\]\) > \.site-header\s*\{[^}]*margin-block-end:\s*0/s,
    );
  });
});
