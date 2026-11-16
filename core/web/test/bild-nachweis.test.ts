import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { bildNachweis } from "../src/lib/detail/bild-nachweis";
import { webRoot } from "./helpers/build-harness";

describe("bildNachweis", () => {
  it("returns CC-BY-SA deed and Urban Equipe source", () => {
    expect(
      bildNachweis({
        bild_url: "/bilder/park.jpg",
        bild_urheber: "Urban Equipe, 2026",
        bild_quelle_url: "https://urban-equipe.ch",
        bild_lizenz: "cc-by-sa-4.0",
      }),
    ).toEqual({
      quelleText: "Urban Equipe, 2026",
      quelleHref: "https://urban-equipe.ch",
      lizenzLabel: "CC-BY-SA 4.0",
      lizenzHref: "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
    });
  });

  it("returns CC0 deed", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://data.stadt-zuerich.ch/images.zip",
        bild_lizenz: "cc0",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://data.stadt-zuerich.ch/images.zip",
      lizenzLabel: "CC0 1.0",
      lizenzHref: "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
    });
  });

  it("returns the Public Domain Mark deed", () => {
    expect(
      bildNachweis({
        bild_urheber: "Baugeschichtliches Archiv, Moser Adolf",
        bild_quelle_url: "https://baz.e-pics.ethz.ch/#detail-asset=loorenkopf",
        bild_lizenz: "public-domain-mark",
      }),
    ).toEqual({
      quelleText: "Baugeschichtliches Archiv, Moser Adolf",
      quelleHref: "https://baz.e-pics.ethz.ch/#detail-asset=loorenkopf",
      lizenzLabel: "Public Domain Mark",
      lizenzHref: "https://creativecommons.org/publicdomain/mark/1.0/deed.de",
    });
  });

  it("shows reserved copyright without a licence href", () => {
    expect(
      bildNachweis({
        bild_urheber: "Zürcher Gemeinschaftszentren",
        bild_quelle_url: "https://gz-zh.ch/photo.jpg",
        bild_lizenz: "urheberrecht-vorbehalten",
      }),
    ).toEqual({
      quelleText: "Zürcher Gemeinschaftszentren",
      quelleHref: "https://gz-zh.ch/photo.jpg",
      lizenzLabel: "Urheberrecht vorbehalten",
      lizenzHref: null,
    });
  });

  it("omits the licence line when lizenz is missing", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://example.org",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://example.org",
      lizenzLabel: null,
      lizenzHref: null,
    });
  });

  it("does not link javascript or relative quelle URLs", () => {
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "javascript:alert(1)",
      })?.quelleHref,
    ).toBeNull();
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "/bilder/x.jpg",
      })?.quelleHref,
    ).toBeNull();
  });

  it("returns null when there is nothing to show", () => {
    expect(bildNachweis({})).toBeNull();
    expect(bildNachweis(null)).toBeNull();
  });

  it("returns null when only a quelle URL exists", () => {
    expect(
      bildNachweis({
        bild_quelle_url: "https://data.stadt-zuerich.ch/images.zip",
      }),
    ).toBeNull();
  });
});

describe("BildNachweis.astro", () => {
  const pageUrl = "https://example.test/de/treffpunkt/park/";
  let render: (nachweis: ReturnType<typeof bildNachweis>) => Promise<string>;
  let closeServer: (() => Promise<void>) | null = null;

  beforeAll(async () => {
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
    const component = (
      await server.ssrLoadModule("/src/components/BildNachweis.astro")
    ).default;
    const container = await AstroContainer.create();
    render = (nachweis) =>
      container.renderToString(component, { props: { nachweis, pageUrl } });
    closeServer = () => server.close();
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it("renders Quelle and licence links for a local photo", async () => {
    const html = await render(
      bildNachweis({
        bild_url: "/bilder/park.jpg",
        bild_urheber: "Urban Equipe, 2026",
        bild_quelle_url: "https://urban-equipe.ch",
        bild_lizenz: "cc-by-sa-4.0",
      }),
    );
    expect(html).toContain('aria-label="Bildnachweis"');
    expect(html).toContain("Quelle:");
    expect(html).toContain('href="https://urban-equipe.ch"');
    expect(html).toContain("Urban Equipe, 2026");
    expect(html).toContain("Lizenz:");
    expect(html).toContain("CC-BY-SA 4.0");
    expect(html).toContain(
      'href="https://creativecommons.org/licenses/by-sa/4.0/deed.de"',
    );
  });

  it("renders nothing for a tint hero", async () => {
    const html = await render(null);
    expect(html).not.toContain("bild-nachweis");
    expect(html).not.toContain("Bildnachweis");
  });
});
