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

  it("uses a contrast-safe marker tint and ink text", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");

    expect(css).toMatch(
      /\.marker-link\s*\{[^}]*background:\s*color-mix\([^}]*var\(--marker-bg,[^}]*var\(--color-paper,[^}]*color:\s*var\(--color-ink,/s,
    );
    expect(css).toContain(
      "border: 1px solid var(--marker-bg, var(--color-type-aktivitaet-marker));",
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
