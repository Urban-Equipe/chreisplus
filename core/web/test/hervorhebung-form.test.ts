import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const webRoot = fileURLToPath(new URL("..", import.meta.url));

function readWeb(relativePath: string): string {
  return readFileSync(join(webRoot, relativePath), "utf8");
}

describe("highlight form on detail pages", () => {
  it("places the form before the correction form on the Ressource page", () => {
    const astro = readWeb("src/pages/de/ressource/[slug].astro");
    const highlight = astro.indexOf("<HervorhebenForm");
    const korrektur = astro.indexOf("<KorrekturhinweisForm");
    expect(highlight).toBeGreaterThan(-1);
    expect(korrektur).toBeGreaterThan(highlight);
    expect(astro).toContain('entityTyp="ressource"');
  });

  it.each([
    ["src/pages/de/treffpunkt/[slug].astro", "treffpunkt"],
    ["src/pages/de/aktivitaet/[slug].astro", "aktivitaet"],
  ])(
    "puts Hervorheben in the Aktionen box before the source row in %s",
    (page, entityTyp) => {
      const astro = readWeb(page);
      const aktionen = astro.indexOf("<DetailAktionen");
      const quellen = astro.indexOf("<DetailQuellenZeile");
      expect(aktionen).toBeGreaterThan(-1);
      expect(quellen).toBeGreaterThan(aktionen);
      expect(astro).toContain(`entityTyp="${entityTyp}"`);
      expect(readWeb("src/components/DetailAktionen.astro")).toContain(
        "<HervorhebenForm",
      );
      expect(readWeb("src/components/DetailQuellenZeile.astro")).toContain(
        "<KorrekturhinweisForm",
      );
    },
  );

  it("posts one click to the relay and keeps the counter private", () => {
    const component = readWeb("src/components/HervorhebenForm.astro");
    const css = readWeb("src/styles/hervorheben.css");
    expect(component).toContain('method="post"');
    expect(component).toContain("de/hervorheben/senden/");
    expect(component).toContain('name="entity_id"');
    expect(component).toContain('name="entity_typ"');
    expect(component).toContain('name="firma"');
    expect(component).toContain("HERVORHEBEN_BUTTON");
    expect(component).toContain("data-hervorheben");
    expect(component).toContain('aria-live="polite"');
    expect(component).not.toMatch(/onsubmit=/);
    expect(component).toContain("preventDefault");
    expect(component).toContain("application/json");
    expect(`${component}\n${css}`).not.toMatch(/altcha/i);
    expect(`${component}\n${css}`).not.toContain("anzahl_tipps");
    expect(component).not.toContain("8090");
    expect(component).not.toMatch(/\/api\/collections\//);
    expect(css).toMatch(/button:disabled[\s\S]*opacity:\s*1/);
    expect(component).toContain("aria-busy");
  });

  it("confirms without indexing the result pages", () => {
    const danke = readWeb("src/pages/de/hervorheben/danke.astro");
    const fehler = readWeb("src/pages/de/hervorheben/fehler.astro");
    expect(danke).toContain("HERVORHEBEN_BESTAETIGUNG");
    expect(danke).toContain("noindex");
    expect(fehler).toContain("HERVORHEBEN_FEHLER");
    expect(fehler).toContain("noindex");
    expect(readWeb("src/lib/meldung/sitemap.ts")).not.toContain("hervorheben");
    expect(readWeb("src/lib/fuss/sitemap.ts")).not.toContain("hervorheben");
  });
});
