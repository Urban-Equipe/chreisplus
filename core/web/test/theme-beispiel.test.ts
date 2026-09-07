import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { assertSeasonPairs } from "../src/lib/theme/apca-pairs";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  webRoot,
} from "./helpers/build-harness";

describe("beispiel-stadt theme", () => {
  const dir = resolve(__dirname, "../../beispiel-stadt");

  it("matches Maximale Trennung herbst and declares local assets", () => {
    resetThemeCache();
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#F1471D");
    expect(snap.types.ressource.fill).toBe("#305C13");
    expect(snap.types.treffpunkt.fill).toBe("#F9A70D");
    expect(snap.assets.fonts.regular).toContain("roboto-regular.woff2");
    expect(snap.assets.fonts.black).toContain("roboto-black.woff2");
    expect(Object.keys(snap.assets.icons).sort()).toEqual([
      "food",
      "make",
      "meet",
    ]);
    expect(Object.keys(snap.assets.fallbacks).sort()).toEqual([
      "food",
      "make",
      "meet",
    ]);
    expect(() => assertSeasonPairs(snap)).not.toThrow();
  });

  it(
    "copies local fonts and renders global theme variables",
    { timeout: BUILD_TEST_TIMEOUT },
    () => {
      build(dir);

      for (const filename of [
        "roboto-regular.woff2",
        "roboto-black.woff2",
      ]) {
        expect(
          existsSync(join(webRoot, "public/theme-assets/fonts", filename)),
        ).toBe(true);
        expect(
          existsSync(join(clientDist, "theme-assets/fonts", filename)),
        ).toBe(true);
      }

      const html = readFileSync(join(clientDist, "de/index.html"), "utf8");
      expect(html).toContain("--color-type-aktivitaet:#F1471D");
      expect(html).toContain("--color-type-aktivitaet-marker:");
      expect(html).toContain("--color-type-aktivitaet-marker-text:");
      expect(html).toContain("theme-assets/fonts/roboto-regular.woff2");
      expect(html).toContain("theme-assets/fonts/roboto-black.woff2");
      expect(html).not.toContain("fonts.googleapis");

      const component = readFileSync(
        join(webRoot, "src/components/ThemeStyles.astro"),
        "utf8",
      );
      expect(component.match(/<style is:global/g)).toHaveLength(2);
    },
  );
});
