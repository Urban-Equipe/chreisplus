import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildThemeFontFaces,
  optionalThemeAssetUrl,
} from "../src/lib/theme/asset-url";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import { webRoot } from "./helpers/build-harness";

describe("zuerich theme", () => {
  const dir = resolve(__dirname, "../../../instance-zuerich");

  it("declares local Roboto font assets", () => {
    resetThemeCache();
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.assets.fonts.regular).toContain("roboto-regular.woff2");
    expect(snap.assets.fonts.black).toContain("roboto-black.woff2");
    expect(
      existsSync(join(dir, "theme/assets/fonts/roboto-regular.woff2")),
    ).toBe(true);
    expect(existsSync(join(dir, "theme/assets/fonts/roboto-black.woff2"))).toBe(
      true,
    );
    expect(existsSync(join(dir, "theme/assets/fonts/OFL.txt"))).toBe(true);
  });

  it("maps font paths to served URLs for ThemeStyles @font-face", () => {
    resetThemeCache();
    const snap = loadTheme(dir);
    const regular = optionalThemeAssetUrl(snap.assets.fonts.regular, "/");
    const black = optionalThemeAssetUrl(snap.assets.fonts.black, "/");

    expect(regular).toBe("/theme-assets/fonts/roboto-regular.woff2");
    expect(black).toBe("/theme-assets/fonts/roboto-black.woff2");

    const themeStyles = readFileSync(
      join(webRoot, "src/components/ThemeStyles.astro"),
      "utf8",
    );
    expect(themeStyles).toContain("buildThemeFontFaces");
    expect(themeStyles).toContain("optionalThemeAssetUrl");

    const fontFaces = buildThemeFontFaces({ regular, black });
    expect(fontFaces).toContain('@font-face{font-family:"Roboto"');
    expect(fontFaces).toContain("font-weight:400");
    expect(fontFaces).toContain("font-weight:900");
    expect(fontFaces).toContain('format("woff2")');
  });
});
