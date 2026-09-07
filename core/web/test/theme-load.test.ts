import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { absLc } from "../src/lib/theme/contrast";
import { themeToCssVars } from "../src/lib/theme/css-vars";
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

describe("loadTheme", () => {
  it("returns monochrome fallback when theme.yml missing", () => {
    const snap = loadTheme(tmpInstance(null));
    expect(snap.source).toBe("fallback");
    expect(snap.neutrals.ink).toBe("#231F20");
    expect(snap.types.aktivitaet.fill).toBe("#231F20");
    for (const typeKey of ENTITY_TYPE_KEYS) {
      const { markerFill, markerText } = snap.types[typeKey];
      expect(markerFill).toBe("#231F20");
      expect(markerText).toBe("#FFFFFF");
      expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
    }
  });

  it("loads active_season type fills from theme.yml", () => {
    const yml = `
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
seasons:
  fruehling:
    types: { aktivitaet: "#FBC707", ressource: "#33BBB4", treffpunkt: "#F89A83" }
  sommer:
    types: { aktivitaet: "#F799D1", ressource: "#6A7D98", treffpunkt: "#A884C1" }
  herbst:
    types: { aktivitaet: "#F1471D", ressource: "#305C13", treffpunkt: "#F9A70D" }
  winter:
    types: { aktivitaet: "#EC008C", ressource: "#2E3192", treffpunkt: "#771014" }
assets:
  logo: theme/assets/logo.svg
  fonts: { regular: theme/assets/fonts/roboto-regular.woff2, black: theme/assets/fonts/roboto-black.woff2 }
  icons: {}
  fallbacks: {}
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#F1471D");
    expect(snap.types.ressource.fill).toBe("#305C13");
    expect(snap.types.treffpunkt.fill).toBe("#F9A70D");
  });

  it("gives each fallback snapshot its own nested objects", () => {
    const first = loadTheme(tmpInstance(null));
    const second = loadTheme(tmpInstance(null));

    expect(first).not.toBe(second);
    expect(first.assets).not.toBe(second.assets);
    expect(first.assets.icons).not.toBe(second.assets.icons);
    expect(first.neutrals).not.toBe(second.neutrals);

    first.assets.icons.food = "theme/assets/icons/food.svg";
    first.assets.fallbacks.food = "theme/assets/fallbacks/food.svg";
    first.assets.fonts.regular = "theme/assets/fonts/roboto-regular.woff2";
    first.neutrals.muted = "#000000";

    expect(second.assets.icons).toEqual({});
    expect(second.assets.fallbacks).toEqual({});
    expect(second.assets.fonts.regular).toBeNull();
    expect(second.neutrals.muted).toBe("#A7A5A6");
    expect(MONOCHROME_FALLBACK.assets.icons).toEqual({});
    expect(MONOCHROME_FALLBACK.neutrals.muted).toBe("#A7A5A6");
  });

  it("deep-freezes the fallback template", () => {
    expect(Object.isFrozen(MONOCHROME_FALLBACK)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.assets)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.assets.icons)).toBe(true);
    expect(Object.isFrozen(MONOCHROME_FALLBACK.types.aktivitaet)).toBe(true);
  });

  it("falls back on invalid active_season", () => {
    const snap = loadTheme(
      tmpInstance(
        'active_season: banana\nneutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }\nseasons: {}\n',
      ),
    );
    expect(snap.source).toBe("fallback");
  });
});

describe("themeToCssVars", () => {
  it("emits required custom properties", () => {
    const snap = loadTheme(tmpInstance(null));
    const css = themeToCssVars(snap);
    expect(css).toContain("--color-ink:");
    expect(css).toContain("--color-type-aktivitaet:");
    expect(css).toContain("--color-type-aktivitaet-text:");
    expect(css).toContain("--color-type-aktivitaet-marker:");
    expect(css).toContain("--color-type-aktivitaet-marker-text:");
    expect(css).toContain("--focus-color:");
  });
});
