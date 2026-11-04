import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { contrastRatio } from "../src/lib/theme/contrast";
import { TEXT_MIN_RATIO } from "../src/lib/theme/hex";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { webRoot } from "./helpers/build-harness";

describe("footer ground", () => {
  it("keeps ink readable on the Zürich primary-light ground", () => {
    resetThemeCache();
    const theme = loadTheme(resolve(__dirname, "../../../instance-zuerich"));
    expect(theme.primaryLight).toBe("#CBE9F5");
    expect(theme.neutrals.ink).toBe("#000000");
    expect(
      contrastRatio(theme.neutrals.ink, theme.primaryLight),
    ).toBeGreaterThanOrEqual(TEXT_MIN_RATIO);
  });

  it("paints the footer with primary-light, ink, and the two decor fills", () => {
    const css = readFileSync(resolve(webRoot, "src/styles/fuss.css"), "utf8");
    expect(css).toMatch(
      /\.site-fuss\s*\{[^}]*background:\s*var\(--color-primary-light/s,
    );
    expect(css).toMatch(/\.site-fuss\s*\{[^}]*color:\s*var\(--color-ink/s);
    expect(css).toMatch(
      /\.site-fuss__circle--a\s*\{[^}]*var\(--color-type-aktivitaet/s,
    );
    expect(css).toMatch(
      /\.site-fuss__circle--b\s*\{[^}]*var\(--color-type-ressource/s,
    );
    expect(css).toMatch(
      /\.site-fuss__partners\s*\{[^}]*background:\s*var\(--color-paper/s,
    );
    expect(css).toContain("0 0 0 2px var(--color-ink");
    expect(css).toContain(
      "color-mix(in srgb, var(--color-ink, #000000) 22%, transparent)",
    );
  });
});
