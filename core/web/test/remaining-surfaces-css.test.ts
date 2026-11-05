import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function source(path: string): string {
  return readFileSync(join(webRoot, path), "utf8");
}

describe("remaining themed surfaces", () => {
  it("sets the start and Kreis hero smaller and headings versal", () => {
    const start = source("src/styles/start.css");
    const theme = source("src/styles/theme.css");
    expect(start).toContain("font-size: clamp(1.75rem, 4vw, 2.75rem);");
    // why: the hero title stays on one line, so the wide cap is 3.5rem.
    expect(start).toContain("font-size: clamp(3rem, 4.2vw, 3.5rem);");
    expect(start).not.toContain("clamp(2rem, 4.5vw, 3.25rem)");
    expect(start).not.toContain("clamp(3.5rem, 4.8vw, 5.25rem)");
    expect(start).toMatch(
      /\.start-hero h1\s*\{[^}]*text-transform:\s*uppercase;/s,
    );
    expect(theme).toMatch(
      /h1,\s*h2,\s*h3,\s*h4,\s*h5,\s*h6\s*\{[^}]*text-transform:\s*uppercase;/s,
    );
  });

  it("uses theme tokens instead of legacy hard-coded ink", () => {
    const styles = [
      "src/styles/suche.css",
      "src/styles/diagnose.css",
      "src/styles/meldung.css",
      "src/styles/karte.css",
      "src/styles/liste.css",
    ].map(source);

    for (const css of styles) {
      expect(css).toContain("var(--color-");
      expect(css).not.toMatch(/#111\b/i);
    }
  });

  it("provides casing utilities and a data-free Eigenschaften badge", () => {
    const theme = source("src/styles/theme.css");
    const list = source("src/styles/liste.css");
    const markup = [
      "src/components/SiteSuche.astro",
      "src/components/EntryCard.astro",
      "src/components/ListeSeite.astro",
      "src/components/AgendaSeite.astro",
    ]
      .map(source)
      .join("\n");

    expect(theme).toMatch(
      /\.hl1\s*\{[^}]*font-weight:\s*900;[^}]*text-transform:\s*uppercase;/s,
    );
    expect(theme).toMatch(
      /\.hl2\s*\{[^}]*font-weight:\s*900;[^}]*text-transform:\s*lowercase;/s,
    );
    expect(list).toContain(".badge-eigenschaft");
    expect(markup).not.toContain("badge-eigenschaft");
  });

  it("draws every focus ring from the derived --focus-color token", () => {
    const sheets = [
      "src/styles/suche.css",
      "src/styles/meldung.css",
      "src/styles/karte.css",
      "src/styles/liste.css",
      "src/styles/kopf.css",
    ];

    for (const path of sheets) {
      const css = source(path);
      for (const [, rule] of css.matchAll(/outline:\s*([^;]+);/g)) {
        if (rule.trim() === "none") continue;
        expect(rule, path).toContain("var(--focus-color");
      }
    }
  });

  it("emits the ink focus colour", () => {
    expect(source("src/lib/theme/css-vars.ts")).toContain(
      "--focus-color:${ink}",
    );
  });

  it("keeps search as a JS-free GET form with styled inner structure", () => {
    const component = source("src/components/SiteSuche.astro");

    expect(component).toContain('method="get"');
    expect(component).toContain('name="q"');
    expect(component).toContain('class="site-suche__label"');
    expect(component).toContain('class="site-suche__eingabe"');
    expect(component).not.toContain("<script");
  });

  it("scrolls search results under the bar and keeps safe areas", () => {
    const css = source("src/styles/suche.css");

    expect(css).toContain("html:has(.suche-scroll)");
    expect(css).toContain(".suche-scroll");
    expect(css).toMatch(/\.suche-scroll > \.site-fuss\s*\{[^}]*flex:\s*none/s);
    expect(css).toContain("env(safe-area-inset-top, 0px)");
    expect(css).toContain("env(safe-area-inset-bottom, 0px)");
    expect(css).toContain("env(safe-area-inset-left, 0px)");
    expect(css).toContain("env(safe-area-inset-right, 0px)");
  });
});
