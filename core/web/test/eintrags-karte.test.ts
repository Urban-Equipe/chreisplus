import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

describe("EintragsKarte theming", () => {
  it("renders a type badge, optional image, and marker source link", () => {
    const component = readFileSync(
      join(webRoot, "src/components/EintragsKarte.astro"),
      "utf8",
    );

    expect(component).toContain('class="eintrags-karte"');
    expect(component).toContain('class="eintrags-karte__badge"');
    expect(component).toContain("model.iconSrc");
    expect(component).toContain('class="eintrags-karte__bild"');
    expect(component).toContain('class="marker-link"');
  });

  it("uses adaptive marker fill and text variables", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");

    expect(css).toContain(
      "background: var(--marker-bg, var(--color-type-aktivitaet-marker));",
    );
    expect(css).toContain(
      "color: var(--marker-text, var(--color-type-aktivitaet-marker-text));",
    );
    expect(css).not.toMatch(
      /\.marker-link\s*\{[^}]*color:\s*var\(--color-ink\)/s,
    );
  });

  it("gives every detail type a themed hero and marker link", () => {
    for (const typeKey of ["aktivitaet", "ressource", "treffpunkt"]) {
      const page = readFileSync(
        join(webRoot, `src/pages/de/${typeKey}/[slug].astro`),
        "utf8",
      );

      expect(page).toContain('class="detail-hero"');
      expect(page).toContain('class="marker-link"');
      expect(page).toContain("<ThemeStyles />");
    }
  });
});
