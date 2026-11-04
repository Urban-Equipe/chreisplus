import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { pinColorsForEntity } from "../src/lib/karte/pin-colors";
import { themeToCssVars } from "../src/lib/theme/css-vars";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { webRoot } from "./helpers/build-harness";

describe("November 2026 brand", () => {
  it("emits no season colour variables", () => {
    resetThemeCache();
    const snap = loadTheme(join(webRoot, "../../beispiel-stadt"));
    expect(themeToCssVars(snap)).not.toMatch(/--color-season-/);
    const sheets = [
      "styles/theme.css",
      "styles/liste.css",
      "styles/kopf.css",
      "styles/fuss.css",
      "styles/start.css",
      "styles/highlight.css",
      "styles/karte.css",
    ];
    for (const sheet of sheets) {
      const css = readFileSync(join(webRoot, "src", sheet), "utf8");
      expect(css, sheet).not.toMatch(/--color-season-/);
    }
  });

  it("keeps category chips off entry cards", () => {
    const component = readFileSync(
      join(webRoot, "src/components/EntryCard.astro"),
      "utf8",
    );
    expect(component).not.toContain("CategoryIconChip");
    expect(component).not.toContain("entry-card__chips");
    expect(component).not.toContain("categoryIcons");
  });

  it("rests primary buttons on primary and hovers them to paper", () => {
    const css = readFileSync(join(webRoot, "src/styles/theme.css"), "utf8");
    expect(css).toMatch(
      /\.start-go[\s\S]*?\{[^}]*background:\s*var\(--color-primary[^}]*color:\s*var\(--color-ink/,
    );
    expect(css).toMatch(
      /\.start-go[\s\S]*?:hover:not\(:disabled\)[\s\S]*?\{[^}]*background:\s*var\(--color-paper[^}]*color:\s*var\(--color-ink/,
    );
    const start = readFileSync(join(webRoot, "src/styles/start.css"), "utf8");
    expect(start).toMatch(
      /\.start-select:hover\s*\{[^}]*background:\s*var\(--color-paper[^}]*color:\s*var\(--color-ink/s,
    );
    expect(start).not.toMatch(
      /\.start-select:hover\s*\{[^}]*background:\s*var\(--color-ink/s,
    );
  });

  it("paints every map pin in its type colour with an ink ring", () => {
    const palette = {
      ink: "#000000",
      types: {
        aktivitaet: { fill: "#FFF0A0" },
        ressource: { fill: "#AF91B8" },
        treffpunkt: { fill: "#F9A70D" },
      },
    };
    for (const typeKey of ["aktivitaet", "ressource", "treffpunkt"] as const) {
      expect(pinColorsForEntity(typeKey, palette)).toEqual({
        pinColor: palette.types[typeKey].fill,
        pinStrokeColor: "#000000",
      });
    }
  });

  it("sets the footer ground to primary-light", () => {
    const css = readFileSync(join(webRoot, "src/styles/fuss.css"), "utf8");
    expect(css).toMatch(
      /\.site-fuss\s*\{[^}]*background:\s*var\(--color-primary-light/s,
    );
  });
});
