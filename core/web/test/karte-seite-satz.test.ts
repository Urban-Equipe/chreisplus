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

  it("uses the sentence on Ressourcen-Karte and the mixed Karte; Liste keeps FilterBar", async () => {
    const ressource = await renderKarte(bare({ typ: "ressource" }));
    const mixed = await renderKarte(bare());
    const liste = await renderListe(bare({ typ: "treffpunkt" }));

    expect(mainHtml(ressource)).toContain("Ressourcen in ");
    expect(mainHtml(mixed)).toContain("Einträge in ");
    for (const html of [ressource, mixed]) {
      expect(mainHtml(html)).not.toContain('class="filter-bar"');
      expect(html).toMatch(/<h1 class="satz-titel"/);
      expect(html).toContain('data-karte-layout="streifen"');
      expect(headerHtml(html)).not.toContain("site-header__ansicht");
      expect(html).not.toContain("kategorie-leiste");
      expect(html).toContain('id="filter-blatt"');
      expect(html).toContain('class="filter-leiste"');
    }
    expect(liste).toContain('class="filter-bar"');
    expect(liste).toContain('<h1 class="visually-hidden"');
    expect(liste).not.toContain('class="satz-titel"');
    expect(liste).not.toContain("kategorie-leiste");
  });
});

describe("Karte sentence position", () => {
  const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");

  it("shares the first grid row with the strip, above the map", () => {
    expect(css).toMatch(
      /main > \.karte-wrap--streifen,\s*main > \.satz-kopf\[data-mount="karte"\]\s*\{[^}]*grid-row:\s*1/s,
    );
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*z-index:\s*[2-5]/s,
    );
    expect(css).not.toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*width:\s*100vw/s,
    );
  });

  it("sizes the free map area under the sentence: 320px, 380px from 64rem", () => {
    // why: the strip grows with the sentence, so the free area stays the same on every Kreis.
    expect(css).toMatch(/--karte-frei:\s*320px/);
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*--karte-frei:\s*380px/,
    );
    expect(css).toMatch(
      /\.satz-kopf\[data-mount="karte"\]\s*\{[^}]*margin:\s*0 0 var\(--karte-frei/s,
    );
  });
});
