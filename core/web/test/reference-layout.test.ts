import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveCardImage } from "../src/lib/theme/resolve-image";
import { webRoot } from "./helpers/build-harness";

const components = join(webRoot, "src/components");

function read(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Pairs emitted markup classes with the CSS selector that styles them. */
function expectShellContract(options: {
  css: string;
  selector: string;
  emit: string;
  pages: string[];
}): void {
  const { css, selector, emit, pages } = options;
  expect(css).toMatch(
    new RegExp(
      `${escapeRegExp(selector)}(?:,\\s*[^,{]+)*\\s*\\{[^}]*max-inline-size:\\s*min\\(`,
    ),
  );
  for (const page of pages) {
    const source = read(page);
    expect(source, page).toContain(emit);
    expect(source, page).not.toContain('class="detail-prose"');
  }
}

const DIAGNOSE_CSS_IMPORTERS = [
  {
    path: "pages/diagnostics/index.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/quelle-melden/index.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/meldung/danke.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/meldung/fehler.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/hervorheben/danke.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/hervorheben/fehler.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/404.astro",
    mainShell: 'class="page-shell page-shell--diagnose"',
  },
  {
    path: "pages/de/aktivitaet/[slug].astro",
    mainShell: 'class="page-shell page-shell--wide"',
  },
  {
    path: "pages/de/ressource/[slug].astro",
    mainShell: 'class="page-shell page-shell--wide"',
  },
  {
    path: "pages/de/treffpunkt/[slug].astro",
    mainShell: 'class="page-shell page-shell--wide"',
  },
] as const;

function diagnoseCssImporterPaths(): string[] {
  return globSync("src/**/*.astro", { cwd: webRoot })
    .filter((path) => read(path.replace(/^src\//, "")).includes("diagnose.css"))
    .map((path) => path.replace(/^src\//, ""))
    .sort();
}

function astroSources(): string {
  return globSync("src/**/*.astro", { cwd: webRoot })
    .map((path) => readFileSync(join(webRoot, path), "utf8"))
    .join("\n");
}

describe("reference layout", () => {
  it("uses English Astro component filenames and Header filterState", () => {
    expect(existsSync(join(components, "Header.astro"))).toBe(true);
    expect(existsSync(join(components, "EntryCard.astro"))).toBe(true);
    expect(existsSync(join(components, "CategoryIconChip.astro"))).toBe(true);
    expect(existsSync(join(components, "SiteKopf.astro"))).toBe(false);
    expect(existsSync(join(components, "EintragsKarte.astro"))).toBe(false);

    const sources = astroSources();
    expect(sources).not.toMatch(/SiteKopf|EintragsKarte/);

    expect(read("components/ListeSeite.astro")).toContain(
      "<Header base={base} filterState={state}",
    );
    expect(read("components/KarteSeite.astro")).toContain(
      "<Header base={base} filterState={state}",
    );
    expect(read("components/AgendaSeite.astro")).toContain(
      "<Header base={base} filterState={state}",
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

    expect(existsSync(join(components, "AnsichtNav.astro"))).toBe(true);
    expect(read("components/ListeSeite.astro")).toContain("<FilterBar");
    expect(read("components/ListeSeite.astro")).toContain('current="liste"');
    expect(read("components/KarteSeite.astro")).toContain("<FilterBar");
    expect(read("components/KarteSeite.astro")).toContain('current="karte"');
    expect(read("components/AgendaSeite.astro")).toContain("<FilterBar");
    expect(read("components/AgendaSeite.astro")).toContain('current="agenda"');
    expect(read("components/AnsichtNav.astro")).toContain(
      'class="ansicht-toggle"',
    );
    expect(read("components/AnsichtNav.astro")).toContain(
      'class="visually-hidden"',
    );

    expect(read("components/StartSeite.astro")).toContain(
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

  it("uses a 3/2/1 CSS grid that stretches a row and skips masonry", () => {
    const css = read("styles/liste.css");

    expect(css).toMatch(
      /\.eintrags-liste\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);[^}]*align-items:\s*stretch;/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*63\.999rem\)\s*\{[^}]*\.eintrags-liste\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s,
    );
    expect(css).toMatch(
      /@media\s*\(max-width:\s*39\.999rem\)\s*\{[^}]*\.eintrags-liste\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/s,
    );
    expect(css).not.toContain("column-count");
    expect(css).not.toMatch(/(?<!-)columns\s*:/);
    expect(css).toMatch(/\.eintrags-liste\s*\{[^}]*align-items:\s*stretch;/s);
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
    const chipRule =
      /\.entry-card__chips\s+\.category-icon-chip\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";

    expect(component).toContain('class="entry-card__chips"');
    expect(css).toMatch(
      /\.entry-card__chips\s*\{[^}]*inset:\s*0\.75rem\s+auto\s+auto\s+0\.75rem;/s,
    );
    expect(chipRule).toContain("background: var(--color-paper, #fff);");
    expect(chipRule).toContain(
      "border: 2px solid var(--card-type-text, var(--color-type-aktivitaet-text));",
    );
    expect(chipRule).toContain("box-sizing: border-box;");
    expect(chipRule).toContain(
      "color: var(--card-type-text, var(--color-type-aktivitaet-text));",
    );
    expect(chipRule).toContain("width: 44px;");
    expect(chipRule).toContain("height: 44px;");
  });

  it("wraps long card body copy without overflow", () => {
    const css = read("styles/liste.css");
    expect(css).toMatch(
      /\.entry-card__body\s*\{[^}]*gap:\s*0\.5rem;[^}]*overflow-wrap:\s*anywhere;[^}]*padding:\s*1rem;/s,
    );
  });

  it("hides browse headings and uses FilterBar instead of liste-page-heading", () => {
    const css = read("styles/liste.css");
    expect(css).not.toContain(".liste-page-heading");

    for (const page of [
      "components/ListeSeite.astro",
      "components/KarteSeite.astro",
      "components/AgendaSeite.astro",
    ]) {
      const source = read(page);
      expect(source).not.toContain("liste-page-heading");
      expect(source).toContain('class="visually-hidden"');
      expect(source).toContain("<FilterBar");
      expect(source).toContain("filterState={state}");
      expect(source).not.toContain("LIST_TYPES");
      expect(source).not.toContain("withTyp");
    }

    expect(read("pages/de/liste/index.astro")).toContain("<h1>Liste</h1>");
    expect(read("pages/de/karte/index.astro")).toContain("<h1>Karte</h1>");
    expect(read("pages/de/liste/index.astro")).not.toContain("FilterBar");

    const agenda = read("components/AgendaSeite.astro");
    expect(agenda).toContain("heading.length === 0");
    expect(agenda).toContain("<h1>Agenda</h1>");
    expect(agenda).not.toContain("<h1>Liste</h1>");
  });

  it("uses explicit page shells without competing body max widths", () => {
    const listeCss = read("styles/liste.css");
    const diagnoseCss = read("styles/diagnose.css");
    const themeCss = read("styles/theme.css");

    expect(themeCss).toContain("--content-max-inline: 90rem");
    expect(themeCss).toMatch(
      /body\s*\{[^}]*margin-block:\s*1\.5rem max\(1\.5rem, env\(safe-area-inset-bottom, 0px\)\);/s,
    );
    expect(listeCss).not.toMatch(/body\s*\{[^}]*max-(inline-size|width)/s);
    expect(diagnoseCss).not.toMatch(/body\s*\{[^}]*max-(inline-size|width)/s);
    expect(themeCss).toMatch(
      /\.page-shell--wide,\s*\.page-shell--diagnose\s*\{[^}]*max-inline-size:\s*min\(var\(--content-max-inline\),\s*100%\s*-\s*2rem\);/s,
    );

    expectShellContract({
      css: themeCss,
      selector: ".page-shell--wide",
      emit: 'class="page-shell page-shell--wide"',
      pages: [
        "components/ListeSeite.astro",
        "components/KarteSeite.astro",
        "components/AgendaSeite.astro",
        "pages/de/suche/index.astro",
        "pages/de/rechtliches/index.astro",
        "pages/de/open-data/index.astro",
        "pages/de/quellen/index.astro",
      ],
    });

    expectShellContract({
      css: themeCss,
      selector: ".page-shell--detail-prose",
      emit: 'class="page-shell page-shell--detail-prose"',
      pages: [
        "pages/de/treffpunkt/[slug].astro",
        "pages/de/ressource/[slug].astro",
        "pages/de/rechtliches/index.astro",
        "pages/de/open-data/index.astro",
        "pages/de/quellen/index.astro",
      ],
    });

    expectShellContract({
      css: themeCss,
      selector: ".page-shell--aktivitaet",
      emit: 'class="page-shell page-shell--aktivitaet"',
      pages: ["pages/de/aktivitaet/[slug].astro"],
    });

    for (const page of [
      "pages/de/treffpunkt/[slug].astro",
      "pages/de/aktivitaet/[slug].astro",
      "pages/de/ressource/[slug].astro",
    ]) {
      expect(read(page)).toContain('"detail"');
    }

    expectShellContract({
      css: themeCss,
      selector: ".page-shell--diagnose",
      emit: 'class="page-shell page-shell--diagnose"',
      pages: DIAGNOSE_CSS_IMPORTERS.filter((entry) =>
        entry.mainShell.includes("page-shell--diagnose"),
      ).map((entry) => entry.path),
    });
  });

  it("enumerates every diagnose.css consumer and its main shell contract", () => {
    expect(diagnoseCssImporterPaths()).toEqual(
      DIAGNOSE_CSS_IMPORTERS.map((entry) => entry.path).sort(),
    );

    for (const { path, mainShell } of DIAGNOSE_CSS_IMPORTERS) {
      const source = read(path);
      expect(source, path).toContain("styles/diagnose.css");
      expect(source, path).toMatch(
        new RegExp(`<(?:main|div)\\s+${escapeRegExp(mainShell)}`),
      );
    }
  });

  it("integrates AboPanel before SiteFuss on browse surfaces", () => {
    const mounts: Record<string, string> = {
      "components/ListeSeite.astro": 'mount="liste"',
      "components/KarteSeite.astro": 'mount="karte"',
      "components/AgendaSeite.astro": 'mount="agenda"',
    };
    for (const [page, mount] of Object.entries(mounts)) {
      const source = read(page);
      expect(source, page).toContain("AboPanel");
      expect(source, page).toContain(mount);
      expect(source.indexOf("<AboPanel")).toBeLessThan(
        source.indexOf("<SiteFuss"),
      );
    }

    expect(read("pages/de/liste/index.astro")).toContain("AboPanel");
    expect(read("pages/de/karte/index.astro")).toContain("AboPanel");
    expect(read("pages/de/liste/index.astro")).toContain("<SiteFuss");
    expect(read("pages/de/karte/index.astro")).toContain("<SiteFuss");
  });

  it("styles abo forms with theme tokens and 44px-equivalent controls", () => {
    const css = read("styles/abo.css");
    expect(css).toContain("var(--color-ink");
    expect(css).toContain("var(--color-paper");
    expect(css).toContain("var(--color-muted");
    expect(css).toContain("var(--focus-color");
    expect(css).toMatch(/min-height:\s*2\.75rem/);
    expect(css).toMatch(/\.abo-hp\s*\{[^}]*clip-path:\s*inset\(50%\)/s);
    expect(css).not.toMatch(
      /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/,
    );
  });
});
