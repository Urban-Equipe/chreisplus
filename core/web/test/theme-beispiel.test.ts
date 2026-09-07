import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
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
    expect(snap.brand.logoAccent).toBe("#48BDE8");
    expect(snap.assets.logo).toBe("theme/assets/logo-full.png");
    expect(snap.assets.logoWordmark).toBe("theme/assets/logo-wordmark.png");
    expect(snap.assets.logoAccentMask).toBe(
      "theme/assets/logo-accent-mask.png",
    );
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

  it("copies local fonts and renders global theme variables", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const buildDir = mkdtempSync(join(tmpdir(), "cp-theme-build-"));
    cpSync(dir, buildDir, { recursive: true });
    const themePath = join(buildDir, "theme.yml");
    writeFileSync(
      themePath,
      readFileSync(themePath, "utf8").replace(
        "logo: theme/assets/logo-full.png",
        "logo: theme/assets/site-logo.png",
      ),
    );
    cpSync(
      join(buildDir, "theme/assets/logo-full.png"),
      join(buildDir, "theme/assets/site-logo.png"),
    );

    try {
      build(buildDir);

      for (const filename of ["roboto-regular.woff2", "roboto-black.woff2"]) {
        expect(
          existsSync(join(webRoot, "public/theme-assets/fonts", filename)),
        ).toBe(true);
        expect(
          existsSync(join(clientDist, "theme-assets/fonts", filename)),
        ).toBe(true);
      }

      const html = readFileSync(join(clientDist, "de/index.html"), "utf8");
      expect(html).toContain("--color-type-aktivitaet:#F1471D");
      expect(html).toContain("--color-brand-logo:#48BDE8");
      expect(html).toContain("--color-type-aktivitaet-marker:");
      expect(html).toContain("--color-type-aktivitaet-marker-text:");
      expect(html).toContain("theme-assets/fonts/roboto-regular.woff2");
      expect(html).toContain("theme-assets/fonts/roboto-black.woff2");
      expect(html).toContain('src="/theme-assets/site-logo.png"');
      expect(html).not.toContain("fonts.googleapis");

      for (const page of [
        "404.html",
        "de/suche/index.html",
        "de/liste/index.html",
        "de/karte/index.html",
        "de/agenda/index.html",
        "de/quelle-melden/index.html",
        "de/meldung/danke/index.html",
        "de/meldung/fehler/index.html",
      ]) {
        const themedHtml = readFileSync(join(clientDist, page), "utf8");
        expect(themedHtml, page).toContain("--color-type-aktivitaet:#F1471D");
        expect(themedHtml, page).toContain("--focus-color:");
      }

      const component = readFileSync(
        join(webRoot, "src/components/ThemeStyles.astro"),
        "utf8",
      );
      expect(component.match(/<style is:global/g)).toHaveLength(2);
    } finally {
      rmSync(buildDir, { recursive: true, force: true });
    }
  });
});
