import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("SiteFuss", () => {
  it("lists the wordmark, three groups, partners, and the meta row", () => {
    const fuss = readSrc("components/SiteFuss.astro");
    const body = fuss.slice(fuss.indexOf("<footer"));
    const mark = body.indexOf('aria-label="Chreisplus Startseite"');
    const entdecken = body.indexOf(">Entdecken<");
    const aktivitaeten = body.indexOf("Aktivitäten");
    const ressourcen = body.indexOf("Ressourcen");
    const treffpunkte = body.indexOf("Treffpunkte");
    const daten = body.indexOf(">Daten & Quellen<");
    const verzeichnis = body.indexOf(">Quellenverzeichnis<");
    const quelle = body.indexOf(">Fehlende Quelle melden<");
    const openData = body.indexOf(">Open Data<");
    const projekt = body.indexOf(">Projekt<");
    const rechtliches = body.indexOf(">Rechtliches<");
    const code = body.indexOf("Code auf GitHub");
    const lead = body.indexOf(">Ein Projekt von<");
    const ue = body.indexOf('aria-label="Urban Equipe, neues Fenster"');
    const koop = body.indexOf("in Kooperation mit");
    const stzh = body.indexOf(
      'aria-label="Stadt Zürich Sozialdepartement, neues Fenster"',
    );
    const cc = body.indexOf("Inhalte und Daten unter CC BY-SA 4.0");
    const github = body.indexOf('aria-label="GitHub, neues Fenster"');
    expect(mark).toBeGreaterThan(-1);
    expect(entdecken).toBeGreaterThan(mark);
    expect(aktivitaeten).toBeGreaterThan(entdecken);
    expect(ressourcen).toBeGreaterThan(aktivitaeten);
    expect(treffpunkte).toBeGreaterThan(ressourcen);
    expect(daten).toBeGreaterThan(treffpunkte);
    expect(verzeichnis).toBeGreaterThan(daten);
    expect(quelle).toBeGreaterThan(verzeichnis);
    expect(openData).toBeGreaterThan(quelle);
    expect(projekt).toBeGreaterThan(openData);
    expect(rechtliches).toBeGreaterThan(projekt);
    expect(code).toBeGreaterThan(rechtliches);
    expect(lead).toBeGreaterThan(code);
    expect(ue).toBeGreaterThan(lead);
    expect(koop).toBeGreaterThan(ue);
    expect(stzh).toBeGreaterThan(koop);
    expect(cc).toBeGreaterThan(stzh);
    expect(github).toBeGreaterThan(cc);
    expect(fuss).toContain('aria-labelledby="fuss-entdecken"');
    expect(fuss).toContain('aria-labelledby="fuss-daten"');
    expect(fuss).toContain('aria-labelledby="fuss-projekt"');
    expect(fuss).toContain('aria-hidden="true"');
    expect(fuss).toContain('alt="Urban Equipe"');
    expect(fuss).toContain('alt="Stadt Zürich Sozialdepartement"');
    expect(fuss).toContain(
      'aria-label="Inhalte und Daten unter CC BY-SA 4.0, neues Fenster"',
    );
    expect(fuss).toContain('aria-label="GitHub, neues Fenster"');
    expect(fuss).toContain('aria-label="Code auf GitHub, neues Fenster"');
    expect(fuss).toContain('aria-label="Urban Equipe, neues Fenster"');
    expect(fuss).toContain(
      'aria-label="Stadt Zürich Sozialdepartement, neues Fenster"',
    );
    expect(fuss).toContain("https://urban-equipe.ch");
    expect(fuss).toContain(
      "https://www.stadt-zuerich.ch/de/politik-und-verwaltung/stadtverwaltung/sd.html",
    );
    expect(fuss).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
    expect(fuss).toContain("https://github.com/Urban-Equipe/chreisplus");
    expect(fuss).toContain("externalLinkAttrs");
    expect(fuss).toContain("<LogoMark");
    expect(fuss).not.toContain("fussInk");
    expect(fuss).not.toContain("<script>");
    expect(fuss).toContain('import "../styles/fuss.css"');
    expect(fuss).not.toContain("meldung.css");
    expect(fuss).toContain(">CC BY-SA 4.0<");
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

  it("sets the primary-light field, decor circles, partner circle, and drops the hairline bar", () => {
    const css = readSrc("styles/fuss.css");
    expect(css).toMatch(
      /\.site-fuss\s*\{[^}]*background:\s*var\(--color-primary-light/s,
    );
    expect(css).toMatch(/\.site-fuss\s*\{[^}]*margin-block-start:\s*3rem/s);
    expect(css).not.toMatch(/\.site-fuss\s*\{[^}]*border-block-start/s);
    expect(css).toMatch(/\.site-fuss__circle--a\s*\{[^}]*11\.25rem/s);
    expect(css).toMatch(/\.site-fuss__circle--b\s*\{[^}]*4\.5rem/s);
    expect(css).toMatch(
      /\.site-fuss__partners\s*\{[^}]*inline-size:\s*min\(17\.5rem,\s*100%\)/s,
    );
    expect(css).toMatch(/\.site-fuss__logo--ue\s*\{[^}]*height:\s*3\.25rem/s);
    expect(css).toMatch(/\.site-fuss__logo--stzh\s*\{[^}]*height:\s*2\.75rem/s);
    expect(css).not.toContain("logo-mark__ink");
    expect(css).toMatch(
      /\.site-fuss__meta\s*\{[^}]*color-mix\(in srgb, var\(--color-ink, #000000\) 22%, transparent\)/s,
    );
    const desktop = /@media\s*\(min-width:\s*64rem\)\s*\{([\s\S]*)\}\s*$/.exec(
      css,
    )?.[1];
    expect(desktop).toBeTruthy();
    expect(desktop).toMatch(/margin-block-start:\s*4rem/);
    expect(desktop).toMatch(/padding-block-start:\s*4rem/);
    expect(desktop).toMatch(/column-gap:\s*2\.5rem/);
    expect(desktop).toMatch(/inline-size:\s*10\.5rem/);
    expect(desktop).toMatch(/inline-size:\s*20rem/);
    expect(desktop).toMatch(/17\.5rem/);
    expect(desktop).toMatch(/7\.5rem/);
    expect(css).toMatch(
      /grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\)/,
    );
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
    expect(fuss).toMatch(/\.site-fuss\s*\{[^}]*margin-block-start:\s*3rem/s);
  });
});
