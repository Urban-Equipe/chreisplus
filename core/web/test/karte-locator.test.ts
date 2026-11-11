import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FeatureCollection } from "geojson";
import { describe, expect, it } from "vitest";
import { pinColorsForEntity } from "../src/lib/karte/pin-colors";
import {
  clusterCountLayer,
  dismissCards,
  featuresOfType,
  fitBoundsThenApplyModeZoom,
  karteAddsClusterUi,
  karteModeFromDataset,
  offsetLngLat,
  ortAnchor,
  pinScreenOffset,
  pinSourceOptions,
  viewPinOffset,
  zoomAfterFit,
  zoomForDefaultView,
} from "../src/scripts/karte-client";
import { webRoot } from "./helpers/build-harness";

const pins = {
  ink: "#000000",
  types: {
    aktivitaet: { fill: "#FFF0A0" },
    ressource: { fill: "#AF91B8" },
    treffpunkt: { fill: "#F9A70D" },
  },
};

const empty: FeatureCollection = { type: "FeatureCollection", features: [] };

describe("locator vs browse map mode", () => {
  it("disables clustering for locator and for a strip of 40 pins or fewer", () => {
    // why: 17 Treffpunkte in Enge were one cluster; a closed strip clusters only above 40 pins.
    expect(pinSourceOptions(empty, "locator")).toEqual({
      type: "geojson",
      data: empty,
      cluster: false,
      // why: feature-state addresses a pin by properties.id.
      promoteId: "id",
    });
    expect(pinSourceOptions(empty, "browse")).toEqual({
      type: "geojson",
      data: empty,
      cluster: false,
      promoteId: "id",
    });
    const many: FeatureCollection = {
      type: "FeatureCollection",
      features: Array.from({ length: 41 }, (_, index) => ({
        type: "Feature",
        properties: { id: String(index) },
        geometry: { type: "Point", coordinates: [8.5, 47.3] },
      })),
    };
    expect(pinSourceOptions(many, "browse")).toMatchObject({
      cluster: true,
      clusterMaxZoom: 14,
      clusterRadius: 40,
      promoteId: "id",
    });
  });

  it("keeps pin clicks when a strip does not cluster", () => {
    // why: the 40-pin gate also skipped popups, so Enge pins did nothing in fullscreen.
    const client = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(client).toContain(
      'if (mode !== "locator" && (kartePinsClickable(layout) || strip || hero))',
    );
    expect(client).toMatch(/clusterLayerIds = PIN_DRAW_ORDER\.flatMap/);
  });

  it("skips cluster layers and pin popups in locator mode", () => {
    expect(karteAddsClusterUi("locator", 80)).toBe(false);
    expect(karteAddsClusterUi("browse", 17)).toBe(false);
    expect(karteAddsClusterUi("browse", 41)).toBe(true);
    expect(karteAddsClusterUi("area", 41)).toBe(true);
  });

  it("prints the full count in marker text, shifted with the circle", () => {
    expect(clusterCountLayer("treffpunkt", "#231F20", [0, 0])).toMatchObject({
      id: "cluster-count-treffpunkt",
      type: "symbol",
      source: "pins-treffpunkt",
      filter: ["has", "point_count"],
      layout: {
        "text-field": "{point_count}",
        "text-font": ["Roboto Black"],
        "text-size": 14,
      },
      paint: {
        "text-color": "#231F20",
        "text-translate": [0, 0],
      },
    });
    expect(
      clusterCountLayer("aktivitaet", "#FFFFFF", [16, -12]).paint?.[
        "text-translate"
      ],
    ).toEqual([16, -12]);
  });

  it("keeps the fitted zoom for browse, locator, and area", () => {
    expect(zoomAfterFit(12, "locator")).toBe(12);
    expect(zoomAfterFit(12, "area")).toBe(12);
    expect(zoomAfterFit(12, "browse")).toBe(zoomForDefaultView(12));
    expect(zoomAfterFit(12, "browse")).toBe(12);
    expect(karteModeFromDataset("area")).toBe("area");
    expect(karteModeFromDataset("locator")).toBe("locator");
    expect(karteModeFromDataset(undefined)).toBe("browse");
  });

  it("fits pin bounds synchronously so zoomAfterFit sees the fitted zoom", () => {
    let zoom = 1;
    const map = {
      fitBounds(
        _bounds: unknown,
        opts: { padding: number; maxZoom: number; duration: number },
      ) {
        expect(opts.duration).toBe(0);
        zoom = 12;
      },
      getZoom: () => zoom,
      setZoom: (next: number) => {
        zoom = next;
      },
    };
    const bounds: [[number, number], [number, number]] = [
      [8.5, 47.3],
      [8.6, 47.4],
    ];
    fitBoundsThenApplyModeZoom(map, bounds, "locator");
    expect(zoom).toBe(12);
    zoom = 1;
    fitBoundsThenApplyModeZoom(map, bounds, "browse");
    expect(zoom).toBe(12);
    zoom = 1;
    fitBoundsThenApplyModeZoom(map, bounds, "area");
    expect(zoom).toBe(12);
  });
});

describe("typed pin layers", () => {
  it("keeps each type in its own source and steps Aktivitäten off the Treffpunkt", () => {
    const features: FeatureCollection = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [8.5, 47.3] },
          properties: { entitaet: "aktivitaet", id: "ak" },
        },
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [8.5, 47.3] },
          properties: { entitaet: "treffpunkt", id: "tp" },
        },
      ],
    };
    expect(featuresOfType(features, "aktivitaet").features).toHaveLength(1);
    expect(
      featuresOfType(features, "treffpunkt").features[0]?.properties,
    ).toMatchObject({
      id: "tp",
    });
    expect(featuresOfType(features, "ressource").features).toHaveLength(0);
    expect(pinScreenOffset("treffpunkt", "area")).toEqual([0, 0]);
    expect(pinScreenOffset("aktivitaet", "area")).not.toEqual([0, 0]);
    expect(pinScreenOffset("aktivitaet", "locator")).toEqual([0, 0]);
    expect(viewPinOffset("aktivitaet", "browse", "aktivitaet")).toEqual([0, 0]);
    expect(viewPinOffset("aktivitaet", "browse", null)).toEqual([30, -22]);
  });

  it("anchors an offset pin at its painted screen position", () => {
    const project = ([lng, lat]: [number, number]) => ({
      x: lng * 10,
      y: lat * 10,
    });
    const unproject = ({ x, y }: { x: number; y: number }) => ({
      lng: x / 10,
      lat: y / 10,
    });
    expect(offsetLngLat([8, 47], [16, -12], project, unproject)).toEqual([
      9.6, 45.8,
    ]);
    expect(offsetLngLat([8, 47], [0, 0], project, unproject)).toEqual([8, 47]);
  });
});

describe("pinColorsForEntity", () => {
  it("uses each entity type fill with an ink ring", () => {
    expect(pinColorsForEntity("aktivitaet", pins)).toEqual({
      pinColor: "#FFF0A0",
      pinStrokeColor: "#000000",
    });
    expect(pinColorsForEntity("ressource", pins).pinColor).toBe("#AF91B8");
    expect(pinColorsForEntity("treffpunkt", pins).pinColor).toBe("#F9A70D");
  });
});

describe("Karte locator chrome", () => {
  it("defaults to browse copy and switches hint, id, and mode for locator", () => {
    const astro = readFileSync(
      join(webRoot, "src/components/Karte.astro"),
      "utf8",
    );
    expect(astro).toContain('mode?: "browse" | "locator"');
    expect(astro).toContain("chreisplus-detail-karte");
    expect(astro).toContain("data-karte-mode");
    expect(astro).toContain("Die Karte benötigt JavaScript.");
    expect(astro).toContain(
      "Die interaktive Karte benötigt JavaScript. Die Liste darunter bleibt",
    );
    expect(astro).toContain("karte-wrap--locator");
    expect(astro).toContain("try {");
    expect(astro).toContain("mountKarte(");
    expect(astro).toContain("mode");
  });

  it("hides the locator canvas until JS mounts and keeps the framed locator height", () => {
    const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
    expect(css).toMatch(
      /\.karte-wrap--locator \.karte-canvas\s*\{[^}]*min-height:\s*28rem/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--locator:not\(\.karte-ist-aktiv\)\s+\.karte-canvas\s*\{[^}]*display:\s*none/s,
    );
    expect(css).toMatch(/\.karte-wrap--locator\s*\{[^}]*margin-block:\s*0/s);
    expect(css).not.toMatch(
      /\.karte-wrap--locator\s*\{[^}]*min-height:\s*28rem/s,
    );
  });
});

describe("DetailOrt", () => {
  it("owns Treffpunkt vs Ort heading, locator Karte, and listing-grid tracks", () => {
    const astro = readFileSync(
      join(webRoot, "src/components/DetailOrt.astro"),
      "utf8",
    );
    expect(astro).toContain('heading = card !== null ? "Treffpunkt" : "Ort"');
    expect(astro).toContain('mode="locator"');
    expect(astro).toContain("<EntryCard");
    expect(astro).toContain('heading="h3"');
    expect(astro).toContain("detail-ort");
    expect(astro).toContain("detail-ort--solo");
    expect(astro).toContain("detail-ort__cards");
    expect(astro).not.toContain("eintrags-liste");
  });

  it("fills the nested prose shell so a locator map is not shrink-wrapped to the canvas", () => {
    const css = readFileSync(join(webRoot, "src/styles/theme.css"), "utf8");
    expect(css).toMatch(
      /\.page-shell--detail-prose\s*\{[^}]*inline-size:\s*100%/s,
    );
  });

  it("stacks the locator at prose width instead of stretching a listing-grid cell", () => {
    const css = readFileSync(join(webRoot, "src/styles/detail.css"), "utf8");
    expect(css).toMatch(
      /\.detail-ort\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s,
    );
    expect(css).not.toMatch(
      /\.detail-ort\s*\{[^}]*grid-template-columns:\s*repeat\(3/s,
    );
    expect(css).not.toMatch(/aspect-ratio:\s*3\s*\/\s*2/);
  });

  it("keeps DetailOrt a prose-width shell and separates it from Korrekturhinweis", () => {
    const component = readFileSync(
      join(webRoot, "src/components/DetailOrt.astro"),
      "utf8",
    );
    expect(component).toContain("page-shell--detail-prose");
    expect(component).toContain('class="detail-ort__lines" data-pagefind-body');
    const ressource = readFileSync(
      join(webRoot, "src/pages/de/ressource/[slug].astro"),
      "utf8",
    );
    const formAt = ressource.indexOf("<KorrekturhinweisForm");
    const mapAt = ressource.indexOf("<DetailOrt");
    expect(formAt).toBeGreaterThan(-1);
    expect(mapAt).toBeGreaterThan(-1);
    expect(ressource.slice(mapAt, formAt)).toMatch(/<\/div>|detail-sheet/);
    const aktivitaet = readFileSync(
      join(webRoot, "src/pages/de/aktivitaet/[slug].astro"),
      "utf8",
    );
    expect(aktivitaet).not.toMatch(/<DetailOrt[\s>]/);
    expect(aktivitaet.indexOf("<DetailQuellenZeile")).toBeGreaterThan(
      aktivitaet.indexOf("<DetailOrtBand"),
    );
    const treffpunkt = readFileSync(
      join(webRoot, "src/pages/de/treffpunkt/[slug].astro"),
      "utf8",
    );
    expect(treffpunkt).not.toMatch(/<DetailOrt[\s>]/);
    expect(treffpunkt.indexOf("<DetailQuellenZeile")).toBeGreaterThan(
      treffpunkt.indexOf("<DetailOrtBand"),
    );
  });
});

describe("ort card anchor", () => {
  const spotTypes = new Set(["treffpunkt", "aktivitaet"]);
  const clusters = () => false;

  it("keeps the marker the tap hit", () => {
    expect(
      ortAnchor({
        ref: { type: "aktivitaet", radius: "pin" },
        spotTypes,
        clusters,
        zoom: 10,
      }),
    ).toEqual({ type: "aktivitaet", radius: "pin" });
  });

  it("guesses the first drawn type when the ref has no tap fields", () => {
    expect(ortAnchor({ ref: {}, spotTypes, clusters, zoom: 16 })).toEqual({
      type: "treffpunkt",
      radius: "pin",
    });
    expect(
      ortAnchor({ ref: {}, spotTypes, clusters: () => true, zoom: 14 }),
    ).toEqual({ type: "treffpunkt", radius: "stapel" });
  });
});

describe("dismissing a card", () => {
  const spies = () => {
    const calls: string[] = [];
    return {
      calls,
      container: {
        focus: (options?: FocusOptions) =>
          calls.push(`focus:${JSON.stringify(options)}`),
      },
      closeCards: () => calls.push("closeCards"),
    };
  };

  it("focuses the container after closing when there is no fullscreen handle", () => {
    const { calls, container, closeCards } = spies();
    dismissCards({ vollbild: null, container, closeCards });
    expect(calls).toEqual(["closeCards", 'focus:{"preventScroll":true}']);
  });

  it("leaves focus to closeAuswahl when a fullscreen handle exists", () => {
    const { calls, container, closeCards } = spies();
    dismissCards({
      vollbild: { closeAuswahl: () => calls.push("closeAuswahl") },
      container,
      closeCards,
    });
    expect(calls).toEqual(["closeAuswahl"]);
  });
});
