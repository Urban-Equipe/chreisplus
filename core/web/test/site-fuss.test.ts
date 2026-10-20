import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("SiteFuss", () => {
  it("lists page links, licence, GitHub, and partner logos in that order", () => {
    const fuss = readSrc("components/SiteFuss.astro");
    expect(fuss).toContain('aria-label="Seiten"');
    const rechtliches = fuss.indexOf("de/rechtliches/");
    const openData = fuss.indexOf("de/open-data/");
    const verzeichnis = fuss.indexOf("de/quellen/");
    const quelle = fuss.indexOf("de/quelle-melden/");
    const cc = fuss.indexOf("https://creativecommons.org/licenses/by-sa/4.0/");
    const github = fuss.indexOf("https://github.com/Urban-Equipe/chreisplus");
    const ue = fuss.indexOf("https://urban-equipe.ch");
    const koop = fuss.indexOf("in Kooperation mit");
    const stzh = fuss.indexOf(
      "https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html",
    );
    expect(rechtliches).toBeGreaterThan(-1);
    expect(openData).toBeGreaterThan(rechtliches);
    expect(verzeichnis).toBeGreaterThan(openData);
    expect(quelle).toBeGreaterThan(verzeichnis);
    expect(cc).toBeGreaterThan(quelle);
    expect(github).toBeGreaterThan(cc);
    expect(ue).toBeGreaterThan(github);
    expect(koop).toBeGreaterThan(ue);
    expect(stzh).toBeGreaterThan(koop);
    expect(fuss).toContain(">Quellenverzeichnis<");
    expect(fuss).toContain('alt="Urban Equipe"');
    expect(fuss).toContain('alt="Stadt Zürich Sozialdepartement"');
    expect(fuss).toContain('aria-label="CC BY-SA 4.0, neues Fenster"');
    expect(fuss).toContain('aria-label="GitHub, neues Fenster"');
    expect(fuss).toContain('aria-label="Urban Equipe, neues Fenster"');
    expect(fuss).toContain(
      'aria-label="Stadt Zürich Sozialdepartement, neues Fenster"',
    );
    expect(fuss).toContain("externalLinkAttrs");
    expect(fuss).not.toContain("<script>");
    expect(fuss).toContain('import "../styles/fuss.css"');
    expect(fuss).not.toContain("meldung.css");
  });

  it("keeps partner logos in core assets, not instance theme", () => {
    expect(existsSync(join(webRoot, "src/assets/fuss/urban-equipe.png"))).toBe(
      true,
    );
    expect(
      existsSync(
        join(webRoot, "src/assets/fuss/stadt-zuerich-sozialdepartement.png"),
      ),
    ).toBe(true);
    expect(readSrc("components/SiteFuss.astro")).not.toContain("theme-assets");
    expect(readSrc("components/SiteFuss.astro")).not.toContain(
      "instance-zuerich",
    );
  });

  it("splits links left and the rest right on desktop, centers three blocks on mobile", () => {
    const css = readSrc("styles/fuss.css");
    expect(css).toMatch(
      /\.site-fuss__end\s*\{[^}]*margin-inline-start:\s*auto/s,
    );
    const mobileCss =
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{([\s\S]*)\}/.exec(css)?.[1] ??
      "";
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.site-fuss__bar\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.site-fuss__bar\s*\{[^}]*align-items:\s*center/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*gap:\s*1\.75rem/s,
    );
    expect(mobileCss).toMatch(/\.site-fuss__sep\s*\{([^}]*)display:\s*none/);
    expect(css).toMatch(/\.site-fuss__logo--ue\s*\{[^}]*height:\s*44px/s);
    expect(css).toMatch(/\.site-fuss__logo--stzh\s*\{[^}]*height:\s*48px/s);
  });

  it("sticks to the viewport bottom when the page is shorter than the viewport", () => {
    const theme = readSrc("styles/theme.css");
    const fuss = readSrc("styles/fuss.css");
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)\s*\{[^}]*display:\s*flex/s,
    );
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)\s*\{[^}]*min-height:\s*calc\(\s*100dvh\s*-\s*1\.5rem\s*-\s*max\(1\.5rem,\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*\)/s,
    );
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)::after\s*\{[^}]*flex:\s*1 1 auto/s,
    );
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)::after\s*\{[^}]*order:\s*1/s,
    );
    expect(theme).toMatch(
      /\.page-shell:has\(\s*>\s*\.site-fuss\s*\)\s*>\s*\.site-fuss\s*\{[^}]*order:\s*2/s,
    );
    expect(fuss).toMatch(/\.site-fuss\s*\{[^}]*margin-block-start:\s*2rem/s);
  });
});
