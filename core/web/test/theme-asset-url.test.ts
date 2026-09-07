import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  optionalThemeAssetUrl,
  themeAssetUrl,
} from "../src/lib/theme/asset-url";
import { webRoot } from "./helpers/build-harness";

describe("themeAssetUrl", () => {
  it("preserves the nested path below theme/assets/", () => {
    expect(themeAssetUrl("theme/assets/fonts/roboto-regular.woff2", "/")).toBe(
      "/theme-assets/fonts/roboto-regular.woff2",
    );
    expect(themeAssetUrl("theme/assets/icons/meet.svg", "/portal/")).toBe(
      "/portal/theme-assets/icons/meet.svg",
    );
    expect(themeAssetUrl("theme/assets/logo.svg", "/")).toBe(
      "/theme-assets/logo.svg",
    );
  });

  it("leaves paths outside theme/assets/ untouched", () => {
    expect(themeAssetUrl("/park.webp", "/")).toBe("/park.webp");
  });

  it("maps optional paths and treats blank values as absent", () => {
    expect(optionalThemeAssetUrl("theme/assets/logo.svg", "/")).toBe(
      "/theme-assets/logo.svg",
    );
    expect(optionalThemeAssetUrl(null, "/")).toBeNull();
    expect(optionalThemeAssetUrl(undefined, "/")).toBeNull();
    expect(optionalThemeAssetUrl("", "/")).toBeNull();
  });
});

describe("theme asset consumers", () => {
  it("share the single mapping helper instead of local basename logic", () => {
    for (const path of [
      "src/components/ThemeStyles.astro",
      "src/components/SiteKopf.astro",
      "src/lib/liste/card.ts",
    ]) {
      const src = readFileSync(join(webRoot, path), "utf8");
      expect(src, path).toContain("theme/asset-url");
      expect(src, path).not.toContain("theme-assets/");
      expect(src, path).not.toContain('.split("/").pop()');
    }
  });
});
