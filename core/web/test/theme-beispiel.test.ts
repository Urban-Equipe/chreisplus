import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { assertSeasonPairs } from "../src/lib/theme/apca-pairs";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import {
  BUILD_TEST_TIMEOUT,
  buildAstro,
  clientDist,
  stripUmamiScripts,
  webRoot,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

describe("beispiel-stadt theme", () => {
  const dir = resolve(__dirname, "../../beispiel-stadt");

  it("matches Maximale Trennung herbst and declares local assets", () => {
    resetThemeCache();
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#E84F0E");
    expect(snap.types.ressource.fill).toBe("#077782");
    expect(snap.types.treffpunkt.fill).toBe("#6D3783");
    expect(snap.season.map((color) => color.fill)).toEqual([
      "#C22E0C",
      "#592D00",
      "#F9B001",
    ]);
    expect(snap.brand.logoAccent).toBe("#48BDE8");
    expect(snap.assets.logo).toBe("theme/assets/logo-full.png");
    expect(snap.assets.logoWordmark).toBe("theme/assets/logo-wordmark.png");
    expect(snap.assets.logoAccentMask).toBe(
      "theme/assets/logo-accent-mask.png",
    );
    expect(snap.assets.fonts.regular).toContain("roboto-regular.woff2");
    expect(snap.assets.fonts.black).toContain("roboto-black.woff2");
    expect(Object.keys(snap.assets.icons).sort()).toEqual([
      "aktivitaet",
      "food",
      "make",
      "meet",
      "raeume",
      "ressource",
      "treffpunkt",
      "unterstuetzung",
      "wissen",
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
  }, async () => {
    const buildDir = mkdtempSync(join(tmpdir(), "cp-theme-build-"));
    cpSync(dir, buildDir, { recursive: true });

    try {
      buildAstro(buildDir);

      for (const filename of ["roboto-regular.woff2", "roboto-black.woff2"]) {
        expect(
          existsSync(join(webRoot, "public/theme-assets/fonts", filename)),
        ).toBe(true);
        expect(
          existsSync(join(clientDist, "theme-assets/fonts", filename)),
        ).toBe(true);
      }

      const html = readFileSync(
        join(clientDist, "diagnostics/index.html"),
        "utf8",
      );
      expect(html).toContain("--color-type-aktivitaet:#E84F0E");
      expect(html).toContain("--color-brand-logo:#48BDE8");
      expect(html).toContain("--color-type-aktivitaet-marker:");
      expect(html).toContain("--color-type-aktivitaet-marker-text:");
      expect(html).toContain("theme-assets/fonts/roboto-regular.woff2");
      expect(html).toContain("theme-assets/fonts/roboto-black.woff2");
      expect(html).toContain('viewBox="0 0 861.19 472.12"');
      expect(html).toContain('class="logo-mark__face"');
      expect(html).not.toContain("/theme-assets/logo-wordmark.png");
      expect(html).not.toContain("fonts.googleapis");
      expect(stripUmamiScripts(html)).not.toMatch(/src="https:\/\//);
      expect(html).not.toMatch(
        /url\(\s*["']?(?:https?:|\/\/|data:|javascript:)/i,
      );

      for (const page of [
        "404.html",
        "de/suche/index.html",
        "de/liste/index.html",
        "de/karte/index.html",
        "de/quelle-melden/index.html",
        "de/meldung/danke/index.html",
        "de/meldung/fehler/index.html",
      ]) {
        const themedHtml = readFileSync(join(clientDist, page), "utf8");
        expect(themedHtml, page).toContain("--color-type-aktivitaet:#E84F0E");
        expect(themedHtml, page).toContain("--focus-color:");
      }

      const server = await startSsrServer({
        CHREISPLUS_INSTANCE: buildDir,
        CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
        CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      });
      try {
        const agendaResponse = await fetchSsr(server.origin, "/de/agenda/");
        expect(agendaResponse.status).toBe(200);
        const agendaHtml = await agendaResponse.text();
        expect(agendaHtml, "/de/agenda/").toContain(
          "--color-type-aktivitaet:#E84F0E",
        );
        expect(agendaHtml, "/de/agenda/").toContain("--focus-color:");
      } finally {
        await server.close();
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
