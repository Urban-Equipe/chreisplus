import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function source(path: string): string {
  return readFileSync(join(webRoot, path), "utf8");
}

describe("remaining themed surfaces", () => {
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
      "src/components/EintragsKarte.astro",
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

  it("keeps search as a JS-free GET form with styled inner structure", () => {
    const component = source("src/components/SiteSuche.astro");

    expect(component).toContain('method="get"');
    expect(component).toContain('name="q"');
    expect(component).toContain('class="site-suche__label"');
    expect(component).toContain('class="site-suche__eingabe"');
    expect(component).not.toContain("<script");
  });
});
