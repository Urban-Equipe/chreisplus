import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { contrastRatio } from "../src/lib/theme/contrast";
import { circleColorTokens, themeToCssVars } from "../src/lib/theme/css-vars";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { ENTITY_TYPE_KEYS, MONOCHROME_FALLBACK } from "../src/lib/theme/types";

const dirs: string[] = [];
afterEach(() => {
  resetThemeCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmpInstance(themeYml: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), "cp-theme-"));
  dirs.push(dir);
  if (themeYml !== null)
    writeFileSync(join(dir, "theme.yml"), themeYml, "utf8");
  return dir;
}

const PALETTE = `
neutrals: { ink: "#000000", paper: "#FFFFFF", muted: "#A7A5A6" }
primary: "#7DC8E6"
primary_light: "#CBE9F5"
standards:
  aktivitaet: "#FFF0A0"
  ressource: "#AF91B8"
  treffpunkt: "#AFC89B"
`;

describe("loadTheme", () => {
  it("returns monochrome fallback when theme.yml missing", () => {
    const snap = loadTheme(tmpInstance(null));
    expect(snap.source).toBe("fallback");
    expect(snap.assets.logo).toBeNull();
    expect(snap.assets.logoPaper).toBeNull();
    expect(snap.neutrals.ink).toBe("#000000");
    expect(snap.primary).toBe("#000000");
    expect(snap.primaryLight).toBe("#FFFFFF");
    expect(snap.types.aktivitaet).toEqual({
      fill: "#000000",
      onFill: "#FFFFFF",
    });
  });

  it("loads the single palette from theme.yml", () => {
    const yml = `
${PALETTE}
assets:
  logo: theme/assets/logo.svg
  logo_paper: theme/assets/logo-paper.svg
  fonts: { regular: theme/assets/fonts/roboto-regular.woff2, black: theme/assets/fonts/roboto-black.woff2 }
  icons: {}
  fallbacks: {}
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.source).toBe("instance");
    expect(snap.primary).toBe("#7DC8E6");
    expect(snap.primaryLight).toBe("#CBE9F5");
    expect(snap.types.aktivitaet.fill).toBe("#FFF0A0");
    expect(snap.types.ressource.fill).toBe("#AF91B8");
    expect(snap.types.treffpunkt.fill).toBe("#AFC89B");
    expect(snap.types.aktivitaet.onFill).toBe("#000000");
    expect(snap.assets.logo).toBe("theme/assets/logo.svg");
    expect(snap.assets.logoPaper).toBe("theme/assets/logo-paper.svg");
  });

  it("falls back on an invalid primary hex", () => {
    const snap = loadTheme(
      tmpInstance(`${PALETTE.replace("#7DC8E6", "not-a-hex")}`),
    );
    expect(snap.source).toBe("fallback");
    expect(snap.primary).toBe(MONOCHROME_FALLBACK.primary);
    expect(snap.assets.logo).toBeNull();
  });

  it("gives each fallback snapshot its own nested objects", () => {
    const first = loadTheme(tmpInstance(null));
    const second = loadTheme(tmpInstance(null));

    expect(first).not.toBe(second);
    expect(first.assets).not.toBe(second.assets);
    expect(first.assets.icons).not.toBe(second.assets.icons);
    expect(first.neutrals).not.toBe(second.neutrals);

    const firstIcons = first.assets.icons as Record<string, string>;
    const firstFallbacks = first.assets.fallbacks as Record<string, string>;
    firstIcons.food = "theme/assets/icons/food.svg";
    firstFallbacks.food = "theme/assets/fallbacks/food.svg";
    first.assets.fonts.regular = "theme/assets/fonts/roboto-regular.woff2";
    first.neutrals.muted = "#000000";

    expect(second.assets.icons).toEqual({});
    expect(second.assets.fallbacks).toEqual({});
    expect(second.assets.illustrations).toEqual({});
    expect(second.assets.fonts.regular).toBeNull();
    expect(second.neutrals.muted).toBe("#A7A5A6");
    expect(MONOCHROME_FALLBACK.assets.icons).toEqual({});
    expect(MONOCHROME_FALLBACK.neutrals.muted).toBe("#A7A5A6");
  });

  it("deep-freezes the fallback template", () => {
    expect(Object.isFrozen(MONOCHROME_FALLBACK)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.assets)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.assets.icons)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.assets.illustrations)).toBe(
      true,
    );
    expect(Object.isFrozen(MONOCHROME_FALLBACK.types.aktivitaet)).toBe(true);
  });

  it("accepts a category drawing as a path or a list of paths", () => {
    const yml = `
${PALETTE}
assets:
  illustrations:
    essen: theme/assets/illustrations/essen.svg
    spielen:
      - theme/assets/illustrations/spielen-1.svg
      - theme/assets/illustrations/spielen-2.svg
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.assets.illustrations).toEqual({
      essen: ["theme/assets/illustrations/essen.svg"],
      spielen: [
        "theme/assets/illustrations/spielen-1.svg",
        "theme/assets/illustrations/spielen-2.svg",
      ],
    });
  });

  it("falls back when primary_light is missing", () => {
    const snap = loadTheme(
      tmpInstance(
        'neutrals: { ink: "#000000", paper: "#FFFFFF", muted: "#A7A5A6" }\nprimary: "#7DC8E6"\n',
      ),
    );
    expect(snap.source).toBe("fallback");
  });
});

describe("themeToCssVars", () => {
  it("emits the November palette and no season or text tokens", () => {
    const snap = loadTheme(tmpInstance(PALETTE));
    const css = themeToCssVars(snap);
    expect(css).toContain("--color-ink:#000000");
    expect(css).toContain("--color-paper:#FFFFFF");
    expect(css).toContain("--color-primary:#7DC8E6");
    expect(css).toContain("--color-primary-on:#000000");
    expect(css).toContain("--color-primary-light:#CBE9F5");
    expect(css).toContain("--color-type-aktivitaet:#FFF0A0");
    expect(css).toContain("--color-type-aktivitaet-on:#000000");
    expect(css).toContain("--focus-color:#000000");
    expect(css).not.toMatch(/--color-season-/);
    expect(css).not.toMatch(/-text:/);
    expect(css).not.toMatch(/-marker/);
    expect(css).not.toContain("--color-brand-logo");
  });

  it("gives the large circle the fill with the highest contrast", () => {
    const snap = loadTheme(tmpInstance(PALETTE));
    const sources = [
      { token: "--color-primary", fill: snap.primary },
      { token: "--color-type-ressource", fill: snap.types.ressource.fill },
      { token: "--color-type-treffpunkt", fill: snap.types.treffpunkt.fill },
    ];
    const slots = circleColorTokens(snap.types.aktivitaet.fill, sources);
    const ranked = [...sources].sort(
      (left, right) =>
        contrastRatio(right.fill, snap.types.aktivitaet.fill) -
          contrastRatio(left.fill, snap.types.aktivitaet.fill) ||
        sources.indexOf(left) - sources.indexOf(right),
    );
    expect(slots[0]).toBe(ranked[0]?.token);
    expect(new Set(slots).size).toBe(3);
    for (const typeKey of ENTITY_TYPE_KEYS) {
      expect(themeToCssVars(snap)).toContain(
        `--color-type-${typeKey}-circle-lg:`,
      );
    }
  });

  it("gives the card smile the highest-contrast fill and the plus the next", () => {
    const snap = loadTheme(tmpInstance(PALETTE));
    const css = themeToCssVars(snap);
    for (const typeKey of ENTITY_TYPE_KEYS) {
      const large = css.match(
        new RegExp(`--color-type-${typeKey}-circle-lg:(var\\([^)]+\\))`),
      )?.[1];
      const middle = css.match(
        new RegExp(`--color-type-${typeKey}-circle-md:(var\\([^)]+\\))`),
      )?.[1];
      expect(css).toContain(`--color-type-${typeKey}-smile:${large}`);
      expect(css).toContain(`--color-type-${typeKey}-plus:${middle}`);
    }
  });
});
