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

  it("renders the gated marker pair: --marker-bg behind --marker-text", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule = /\.marker-link\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(rule).toContain(
      "background: var(--marker-bg, var(--color-type-aktivitaet-marker));",
    );
    expect(rule).toContain(
      "color: var(--marker-text, var(--color-type-aktivitaet-marker-text));",
    );
    expect(rule).toContain(
      "border: 1px solid var(--marker-bg, var(--color-type-aktivitaet-marker));",
    );
    // No tint layer: the APCA/WCAG gate validates markerText on markerFill.
    expect(rule).not.toContain("color-mix");
    expect(rule).not.toContain("28%");
  });

  it("keeps the non-colour hover and focus cue on marker links", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const rule =
      /\.marker-link:hover,\s*\.marker-link:focus-visible\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(rule).toContain("text-decoration: underline;");
    expect(rule).toContain("outline: 2px solid var(--focus-color, #231f20);");
  });

  it("passes both marker vars and the type text token per entity type", () => {
    const component = readFileSync(
      join(webRoot, "src/components/EintragsKarte.astro"),
      "utf8",
    );

    for (const token of [
      "--card-type: var(--color-type-${model.typeKey})",
      "--card-type-text: var(--color-type-${model.typeKey}-text)",
      "--marker-bg: var(--color-type-${model.typeKey}-marker)",
      "--marker-text: var(--color-type-${model.typeKey}-marker-text)",
    ]) {
      expect(component).toContain(token);
    }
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
