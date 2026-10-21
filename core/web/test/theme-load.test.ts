import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { absLc, contrastRatio } from "../src/lib/theme/contrast";
import { seasonCircleSlots, themeToCssVars } from "../src/lib/theme/css-vars";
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
    expect(snap.brand.logoAccent).toBe("#48BDE8");
    expect(snap.assets.logo).toBeNull();
    expect(snap.assets.logoWordmark).toBeNull();
    expect(snap.assets.logoAccentMask).toBeNull();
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
standards:
  aktivitaet: "#E84F0E"
  ressource: "#077782"
  treffpunkt: "#6D3783"
seasons:
  fruehling:
    palette: ["#F7B096", "#F5B4D2", "#C2DCAF"]
  sommer:
    palette: ["#4ABFD8", "#B396C2", "#FFF69B"]
  herbst:
    palette: ["#C22E0C", "#592D00", "#F9B001"]
  winter:
    palette: ["#0C563D", "#312682", "#E4017E"]
brand:
  logo_accent: "#48BDE8"
assets:
  logo: theme/assets/logo-full.png
  logo_wordmark: theme/assets/logo-wordmark.png
  logo_accent_mask: theme/assets/logo-accent-mask.png
  fonts: { regular: theme/assets/fonts/roboto-regular.woff2, black: theme/assets/fonts/roboto-black.woff2 }
  icons: {}
  fallbacks: {}
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#E84F0E");
    expect(snap.types.ressource.fill).toBe("#077782");
    expect(snap.types.treffpunkt.fill).toBe("#6D3783");
    expect(snap.season[0].fill).toBe("#C22E0C");
    expect(snap.season[2].fill).toBe("#F9B001");
    expect(snap.brand.logoAccent).toBe("#48BDE8");
    expect(snap.assets.logo).toBe("theme/assets/logo-full.png");
    expect(snap.assets.logoWordmark).toBe("theme/assets/logo-wordmark.png");
    expect(snap.assets.logoAccentMask).toBe(
      "theme/assets/logo-accent-mask.png",
    );
  });

  it("defaults brand logo accent when brand section is missing", () => {
    const yml = `
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
standards:
  aktivitaet: "#E84F0E"
  ressource: "#077782"
  treffpunkt: "#6D3783"
seasons:
  fruehling:
    palette: ["#F7B096", "#F5B4D2", "#C2DCAF"]
  sommer:
    palette: ["#4ABFD8", "#B396C2", "#FFF69B"]
  herbst:
    palette: ["#C22E0C", "#592D00", "#F9B001"]
  winter:
    palette: ["#0C563D", "#312682", "#E4017E"]
assets:
  logo: theme/assets/logo-full.png
  logo_wordmark: theme/assets/logo-wordmark.png
  logo_accent_mask: theme/assets/logo-accent-mask.png
  icons: {}
  fallbacks: {}
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.source).toBe("instance");
    expect(snap.brand.logoAccent).toBe("#48BDE8");
  });

  it("falls back on invalid brand logo_accent hex", () => {
    const yml = `
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
brand:
  logo_accent: "not-a-hex"
standards:
  aktivitaet: "#E84F0E"
  ressource: "#077782"
  treffpunkt: "#6D3783"
seasons:
  fruehling:
    palette: ["#F7B096", "#F5B4D2", "#C2DCAF"]
  sommer:
    palette: ["#4ABFD8", "#B396C2", "#FFF69B"]
  herbst:
    palette: ["#C22E0C", "#592D00", "#F9B001"]
  winter:
    palette: ["#0C563D", "#312682", "#E4017E"]
assets:
  icons: {}
  fallbacks: {}
`;
    const snap = loadTheme(tmpInstance(yml));
    expect(snap.source).toBe("fallback");
    expect(snap.brand.logoAccent).toBe(MONOCHROME_FALLBACK.brand.logoAccent);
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
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
standards:
  aktivitaet: "#E84F0E"
  ressource: "#077782"
  treffpunkt: "#6D3783"
seasons:
  fruehling:
    palette: ["#F7B096", "#F5B4D2", "#C2DCAF"]
  sommer:
    palette: ["#4ABFD8", "#B396C2", "#FFF69B"]
  herbst:
    palette: ["#C22E0C", "#592D00", "#F9B001"]
  winter:
    palette: ["#0C563D", "#312682", "#E4017E"]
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
    expect(css).toContain("--color-brand-logo:#48BDE8");
    expect(css).toContain("--color-brand-logo-on:#231F20");
    expect(css).toContain("--color-type-aktivitaet:");
    expect(css).toContain("--color-type-aktivitaet-text:");
    expect(css).toContain("--color-type-aktivitaet-marker:");
    expect(css).toContain("--color-type-aktivitaet-marker-text:");
    expect(css).toContain("--color-type-aktivitaet-on-fill:");
    expect(css).toContain("--color-type-ressource-on-fill:");
    expect(css).toContain("--color-type-treffpunkt-on-fill:");
    expect(css).toContain("--color-season-1:");
    expect(css).toContain("--color-season-3-text:");
    expect(css).toContain("--focus-color:");
    expect(css).toContain(
      "--color-type-aktivitaet-circle-lg:var(--color-season-",
    );
  });

  it("gives the large circle the season colour with the highest contrast", () => {
    const fills = ["#C22E0C", "#592D00", "#F9B001"];
    const ground = "#E84F0E";
    const slots = seasonCircleSlots(ground, fills);
    const ratios = fills.map((fill) => contrastRatio(fill, ground));
    const best = ratios.indexOf(Math.max(...ratios)) + 1;

    expect(slots[0]).toBe(best);
    expect(new Set(slots).size).toBe(3);
  });
});
