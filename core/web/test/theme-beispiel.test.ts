import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { assertThemeApca } from "../src/lib/theme/apca-pairs";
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

  it("loads the November palette and declares local assets", () => {
    resetThemeCache();
    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.primary).toBe("#7DC8E6");
    expect(snap.primaryLight).toBe("#CBE9F5");
    expect(snap.neutrals.ink).toBe("#000000");
    expect(snap.types.aktivitaet.fill).toBe("#FFF0A0");
    expect(snap.types.ressource.fill).toBe("#AF91B8");
    expect(snap.types.treffpunkt.fill).toBe("#AFC89B");
    expect(snap.assets.logo).toBe("theme/assets/logo.svg");
    expect(snap.assets.logoPaper).toBe("theme/assets/logo-paper.svg");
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
    expect(snap.assets.illustrations).toEqual({
      food: ["theme/assets/illustrations/essen.svg"],
      make: ["theme/assets/illustrations/machen.svg"],
      meet: ["theme/assets/illustrations/treffen-1.svg"],
    });
    expect(() =>
      assertThemeApca({
        neutrals: snap.neutrals,
        primary: snap.primary,
        primary_light: snap.primaryLight,
        standards: {
          aktivitaet: snap.types.aktivitaet.fill,
          ressource: snap.types.ressource.fill,
          treffpunkt: snap.types.treffpunkt.fill,
        },
      }),
    ).not.toThrow();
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
      expect(html).toContain("--color-type-aktivitaet:#FFF0A0");
      expect(html).toContain("--color-primary:#7DC8E6");
      expect(html).not.toContain("--color-season-");
      expect(html).toContain("theme-assets/fonts/roboto-regular.woff2");
      expect(html).toContain("theme-assets/fonts/roboto-black.woff2");
      expect(html).toContain("/theme-assets/logo.svg");
      expect(html).not.toContain('class="logo-mark__face"');
      expect(html).not.toContain("/theme-assets/logo-wordmark.png");
      expect(html).not.toContain("/theme-assets/logo-full.png");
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
        expect(themedHtml, page).toContain("--color-type-aktivitaet:#FFF0A0");
        expect(themedHtml, page).not.toContain("--color-season-");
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
          "--color-type-aktivitaet:#FFF0A0",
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
