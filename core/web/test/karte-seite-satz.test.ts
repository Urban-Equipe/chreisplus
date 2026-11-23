import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { FilterState } from "../src/lib/filter/state";
import { mini, webRoot } from "./helpers/build-harness";

function bare(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

function headerHtml(html: string): string {
  const start = html.indexOf("<header");
  const end = html.indexOf("</header>");
  return html.slice(start, end);
}

function mainHtml(html: string): string {
  const start = html.indexOf("<main");
  const end = html.indexOf("</main>");
  return html.slice(start, end);
}

describe("Karte sentence pages", () => {
  let renderKarte: (state: FilterState) => Promise<string>;
  let renderListe: (state: FilterState) => Promise<string>;
  let closeServer: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    process.env.CHREISPLUS_INSTANCE = mini;
    process.env.CHREISPLUS_NOW = "2026-09-01T10:30:00+02:00";
    const { getViteConfig } = await import("astro/config");
    const { experimental_AstroContainer: AstroContainer } = await import(
      "astro/container"
    );
    const { createServer } = await import("vite");
    const viteConfig = await getViteConfig(
      {},
      { configFile: false, root: webRoot, srcDir: "./src" },
    )({ mode: "test", command: "serve" });
    const server = await createServer(viteConfig);
    await server.pluginContainer.buildStart({});
    const karte = (
      await server.ssrLoadModule("/src/components/KarteSeite.astro")
    ).default;
    const liste = (
      await server.ssrLoadModule("/src/components/ListeSeite.astro")
    ).default;
    const container = await AstroContainer.create();
    renderKarte = (state) =>
      container.renderToString(karte, { props: { state } });
    renderListe = (state) =>
      container.renderToString(liste, { props: { state } });
    closeServer = () => server.close();
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it("shows the sentence on Treffpunkte Karte and drops the old filter chrome", async () => {
    const html = await renderKarte(bare({ typ: "treffpunkt" }));
    const main = mainHtml(html);
    const h1 = main.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "";

    expect(h1).toMatch(/class="satz-titel"/);
    expect(h1).toContain("ganz Zürich");
    expect(h1).toContain('href="#filter-blatt"');
    expect(h1).toContain('data-filter-section="ort"');
    expect(h1).toContain('data-filter-section="kategorie"');
    expect(h1).not.toContain("visually-hidden");
    expect(main).not.toContain('class="filter-bar"');
    expect(main).not.toContain("kategorie-leiste");
    expect(main.indexOf("karte-wrap--streifen")).toBeLessThan(
      main.indexOf('class="satz-titel"'),
    );
    expect(main.indexOf('class="satz-titel"')).toBeLessThan(
      main.indexOf("eintrags-liste"),
    );
    expect(main).not.toContain("Diese Auswahl abonnieren");
    expect(main).not.toContain('class="abo-panel"');
    expect(main.indexOf("eintrags-liste")).toBeLessThan(
      main.indexOf('id="filter-blatt"'),
    );
    expect(main.indexOf('id="filter-blatt"')).toBeLessThan(
      main.indexOf('class="filter-leiste"'),
    );
    expect(html).toContain('data-karte-layout="streifen"');
    expect(headerHtml(html)).not.toContain('aria-label="Ansicht"');
    expect(headerHtml(html)).not.toContain("site-header__ansicht");

    const kreis = await renderKarte(bare({ typ: "treffpunkt", kreis: 1 }));
    expect(kreis).toContain('data-kreis="1"');
    expect(mainHtml(kreis)).toContain("Kreis 1");
    expect(mainHtml(kreis)).not.toContain('class="filter-bar"');
  });

  it("shows the sentence on Aktivitäten Karte without Ansicht in the header", async () => {
    const html = await renderKarte(bare({ typ: "aktivitaet" }));
    const h1 = mainHtml(html).match(/<h1\b[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "";

    expect(h1).toMatch(/class="satz-titel"/);
    expect(h1).toContain("ganz Zürich");
    expect(h1).toContain('href="#filter-blatt"');
    expect(h1).toContain('data-filter-section="ort"');
    expect(mainHtml(html)).not.toContain('class="filter-bar"');
    expect(mainHtml(html)).not.toContain("kategorie-leiste");
    expect(headerHtml(html)).not.toContain("site-header__ansicht");
    expect(html).toContain('data-karte-layout="streifen"');
    expect(html).toContain('id="filter-blatt"');
    expect(html).toContain('class="filter-leiste"');
    expect(html).toContain("Diese Auswahl abonnieren");
    expect(html).toContain('class="abo-panel"');
  });

  it("keeps FilterBar on Ressourcen-Karte, the mixed Karte, and Liste", async () => {
    const ressource = await renderKarte(bare({ typ: "ressource" }));
    const mixed = await renderKarte(bare());
    const liste = await renderListe(bare({ typ: "treffpunkt" }));

    for (const html of [ressource, mixed]) {
      expect(html).toContain('class="filter-bar"');
      expect(html).toContain('class="visually-hidden"');
      expect(html).not.toContain('class="satz-titel"');
      expect(html).toContain("kategorie-leiste");
    }
    expect(liste).toContain('class="filter-bar"');
    expect(liste).toContain('<h1 class="visually-hidden"');
    expect(liste).not.toContain('class="satz-titel"');
    expect(liste).not.toContain("kategorie-leiste");
  });
});

describe("Karte sentence position", () => {
  const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");

  it("places the sentence at 112px and 136px from 64rem, in the content column", () => {
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*top:\s*112px/s,
    );
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*top:\s*136px/s,
    );
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*z-index:\s*[2-5]/s,
    );
    expect(css).not.toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*width:\s*100vw/s,
    );
  });

  it("pads the card list to about 446px and 464px without changing the strip height", () => {
    expect(css).toMatch(/446px/);
    expect(css).toMatch(/464px/);
    expect(css).toMatch(/\.karte-wrap--streifen\s*\{[^}]*height:\s*430px/s);
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*\.karte-wrap--streifen\s*\{[^}]*height:\s*440px/s,
    );
  });
});
