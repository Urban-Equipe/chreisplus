import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveCardImage } from "../src/lib/theme/resolve-image";
import { webRoot } from "./helpers/build-harness";

const components = join(webRoot, "src/components");

function read(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

function astroSources(): string {
  return globSync("src/**/*.astro", { cwd: webRoot })
    .map((path) => readFileSync(join(webRoot, path), "utf8"))
    .join("\n");
}

describe("reference layout", () => {
  it("uses English Astro component filenames and activeType wiring", () => {
    expect(existsSync(join(components, "Header.astro"))).toBe(true);
    expect(existsSync(join(components, "EntryCard.astro"))).toBe(true);
    expect(existsSync(join(components, "CategoryIconChip.astro"))).toBe(true);
    expect(existsSync(join(components, "SiteKopf.astro"))).toBe(false);
    expect(existsSync(join(components, "EintragsKarte.astro"))).toBe(false);

    const sources = astroSources();
    expect(sources).not.toMatch(/SiteKopf|EintragsKarte/);

    expect(read("components/ListeSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );
    expect(read("components/KarteSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );
    expect(read("components/AgendaSeite.astro")).toContain(
      "<Header base={base} activeType={state.typ}",
    );

    expect(read("pages/de/aktivitaet/[slug].astro")).toContain(
      '<Header base={base} activeType="aktivitaet"',
    );
    expect(read("pages/de/ressource/[slug].astro")).toContain(
      '<Header base={base} activeType="ressource"',
    );
    expect(read("pages/de/treffpunkt/[slug].astro")).toContain(
      '<Header base={base} activeType="treffpunkt"',
    );

    expect(read("pages/de/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/karte/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/liste/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/quelle-melden/index.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/meldung/danke.astro")).toContain(
      "<Header base={base} activeType={null}",
    );
    expect(read("pages/de/meldung/fehler.astro")).toContain(
      "<Header base={base} activeType={null}",
    );

    const suche = read("pages/de/suche/index.astro");
    expect(suche).toContain("<Header base={base} activeType={null}");
    expect(suche).toContain('searchFormId="suche-hauptform"');
  });

  it("uses a 3/2/1 CSS grid without stretch or masonry", () => {
    const css = read("styles/liste.css");

    expect(css).toMatch(
      /\.eintrags-liste\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);[^}]*align-items:\s*start;/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.eintrags-liste\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*39\.999rem\)\s*\{[^}]*\.eintrags-liste\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/s,
    );
    expect(css).not.toContain("column-count");
    expect(css).not.toMatch(/(?<!-)columns\s*:/);
    expect(css).not.toMatch(/align-items:\s*stretch/);
  });

  it("locks card media to a 3:2 cover crop", () => {
    const css = read("styles/liste.css");

    expect(css).toMatch(
      /\.entry-card__media\s*\{[^}]*aspect-ratio:\s*3\s*\/\s*2;[^}]*overflow:\s*hidden;/s,
    );
    expect(css).toMatch(
      /\.entry-card__media\s*>\s*img\s*\{[^}]*object-fit:\s*cover;/s,
    );
    expect(css).not.toMatch(/\.entry-card__tint\s*\{[^}]*object-fit:/s);
  });

  it("ends every card-context entity type in a typfarbene tint fallback", () => {
    for (const typeKey of ["aktivitaet", "ressource", "treffpunkt"] as const) {
      expect(
        resolveCardImage({
          typeKey,
          bilder: null,
          treffpunktBilder: null,
          primaryKategorie: null,
          fallbacks: {},
          alt: "Test",
          context: "card",
        }),
      ).toEqual({ kind: "tint" });
    }
  });

  it("overlays icon chips with gated marker tokens at 44×44", () => {
    const css = read("styles/liste.css");
    const component = read("components/EntryCard.astro");

    expect(component).toContain('class="entry-card__chips"');
    expect(css).toMatch(
      /\.entry-card__chips\s*\{[^}]*inset:\s*0\.75rem\s+auto\s+auto\s+0\.75rem;/s,
    );
    expect(css).toMatch(
      /\.entry-card__chips\s+\.category-icon-chip\s*\{[^}]*background:\s*var\(--marker-bg(?:,\s*var\(--color-type-aktivitaet-marker\))?[^)]*\);[^}]*color:\s*var\(--marker-text(?:,\s*var\(--color-type-aktivitaet-marker-text\))?[^)]*\);[^}]*width:\s*44px;[^}]*height:\s*44px;/s,
    );
  });

  it("wraps long card body copy without overflow", () => {
    const css = read("styles/liste.css");
    expect(css).toMatch(/\.entry-card__body\s*\{[^}]*overflow-wrap:\s*anywhere;/s);
  });

  it("styles single-type list, map and agenda headings but keeps mixed hubs neutral", () => {
    const css = read("styles/liste.css");

    expect(css).toContain(".liste-page-heading");
    expect(css).toMatch(/\.liste-page-heading\s*\{[^}]*--page-type:/s);
    expect(css).toMatch(/\.liste-page-heading\s*\{[^}]*--page-type-text:/s);
    expect(css).toMatch(
      /\.liste-page-heading\s*\{[^}]*border-bottom:\s*4px\s+solid\s+var\(--page-type\);/s,
    );
    expect(css).toMatch(
      /\.liste-page-heading\s*\{[^}]*color:\s*var\(--page-type-text\);/s,
    );
    expect(css).not.toMatch(
      /\.liste-page-heading\s*\{[^}]*color:\s*var\(--page-type\);/s,
    );
    expect(css).toMatch(
      /\.liste-page-heading::after\s*\{[^}]*border-top:[^;]*var\(--page-type-text\);/s,
    );
    expect(css).not.toMatch(
      /\.liste-page-heading::after\s*\{[^}]*var\(--page-type\);/s,
    );

    for (const page of ["components/ListeSeite.astro", "components/KarteSeite.astro", "components/AgendaSeite.astro"]) {
      const source = read(page);
      expect(source).toContain('class="liste-page-heading"');
      expect(source).toContain("state.typ");
      expect(source).toContain("--page-type: var(--color-type-${state.typ})");
      expect(source).toContain(
        "--page-type-text: var(--color-type-${state.typ}-text)",
      );
    }

    expect(read("pages/de/liste/index.astro")).toContain("<h1>Liste</h1>");
    expect(read("pages/de/karte/index.astro")).toContain("<h1>Karte</h1>");
    expect(read("pages/de/liste/index.astro")).not.toContain("liste-page-heading");
  });

  it("uses explicit page shells without competing body max widths", () => {
    const listeCss = read("styles/liste.css");
    const diagnoseCss = read("styles/diagnose.css");

    expect(listeCss).toContain("--content-max-inline: 90rem");
    expect(listeCss).toContain(".page-shell--wide");
    expect(listeCss).toContain(".page-shell--detail-prose");
    expect(listeCss).toMatch(/body\s*\{[^}]*margin-block:\s*1\.5rem;/s);
    expect(listeCss).not.toMatch(/body\s*\{[^}]*max-(inline-size|width)/s);
    expect(diagnoseCss).toContain(".page-shell--diagnose");
    expect(diagnoseCss).not.toMatch(/body\s*\{[^}]*max-(inline-size|width)/s);

    for (const page of [
      "components/ListeSeite.astro",
      "components/KarteSeite.astro",
      "components/AgendaSeite.astro",
    ]) {
      expect(read(page)).toContain('class="page-shell page-shell--wide"');
    }

    for (const page of [
      "pages/de/treffpunkt/[slug].astro",
      "pages/de/aktivitaet/[slug].astro",
      "pages/de/ressource/[slug].astro",
    ]) {
      const source = read(page);
      expect(source).toContain('class="page-shell page-shell--wide"');
      expect(source).toContain('class="detail-prose"');
      expect(source).toContain('"detail"');
    }

    expect(read("pages/de/index.astro")).toContain(
      'class="page-shell page-shell--diagnose"',
    );
  });
});
