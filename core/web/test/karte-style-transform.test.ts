import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import {
  initialCameraOptions,
  narrowCityZoom,
  overviewFrame,
  paddedFitZoom,
  transformStyleWithLocalPmtiles,
  zoomForDefaultView,
  zoomOutLimit,
} from "../src/scripts/karte-client";

describe("initialCameraOptions", () => {
  it("opens on quartier bounds instead of the world", () => {
    const zurich: [[number, number], [number, number]] = [
      [8.4, 47.3],
      [8.6, 47.45],
    ];
    expect(initialCameraOptions(zurich)).toEqual({
      bounds: zurich,
      fitBoundsOptions: { padding: 48, maxZoom: 15, duration: 0 },
    });
  });

  it("falls back to a world view only without bounds", () => {
    expect(initialCameraOptions()).toEqual({ center: [0, 0], zoom: 1 });
  });
});

describe("zoomForDefaultView", () => {
  it("keeps the fitted zoom so the default view shows the places", () => {
    expect(zoomForDefaultView(12)).toBe(12);
  });

  it("does not go below zero", () => {
    expect(zoomForDefaultView(0)).toBe(0);
  });
});

describe("transformStyleWithLocalPmtiles", () => {
  it("retains runtime pin elements above the rewritten next basemap", () => {
    const previous = {
      version: 8,
      sources: {
        basemap: { type: "vector", url: "pmtiles://old-basemap.pmtiles" },
        pins: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
      },
      layers: [
        { id: "background", type: "background" },
        { id: "land", type: "fill", source: "basemap", "source-layer": "land" },
        { id: "clusters", type: "circle", source: "pins" },
        { id: "unclustered-point", type: "circle", source: "pins" },
      ],
    } satisfies StyleSpecification;
    const next = {
      version: 8,
      glyphs: "fonts/{fontstack}/{range}.pbf",
      sources: {
        basemap: { type: "vector", url: "https://example.test/basemap.json" },
      },
      layers: [
        { id: "background", type: "background" },
        { id: "land", type: "fill", source: "basemap", "source-layer": "land" },
        {
          id: "places_subplace",
          type: "symbol",
          source: "basemap",
          "source-layer": "places",
        },
      ],
    } satisfies StyleSpecification;

    const transformed = transformStyleWithLocalPmtiles(
      previous,
      next,
      "https://example.test/karte/basemap.pmtiles",
      "https://example.test/karte/basemap-style.json",
    );

    expect(transformed.glyphs).toBe(
      "https://example.test/karte/fonts/{fontstack}/{range}.pbf",
    );
    expect(transformed.sources).toEqual({
      basemap: {
        type: "vector",
        url: "pmtiles://https://example.test/karte/basemap.pmtiles",
      },
      pins: previous.sources.pins,
    });
    // why: neighbourhood labels have no product role and painted as blue pills.
    expect(transformed.layers.map(({ id }) => id)).toEqual([
      "background",
      "land",
      "clusters",
      "unclustered-point",
    ]);
    expect(new Set(transformed.layers.map(({ id }) => id)).size).toBe(
      transformed.layers.length,
    );
  });
});

describe("overview frame", () => {
  const city: [[number, number], [number, number]] = [
    [8.45, 47.32],
    [8.58, 47.43],
  ];
  const inside: [number, number] = [8.54, 47.37];
  const outlier: [number, number] = [8.52, 47.948];

  it("fits pins inside the city and leaves a point near 47.948° N out", () => {
    expect(overviewFrame([inside, outlier], city)).toEqual([inside, inside]);
    expect(overviewFrame([outlier], city)).toEqual(city);
  });

  it("raises the narrow city strip to the fullscreen city zoom", () => {
    const strip = paddedFitZoom(
      city,
      { width: 390, height: 430 },
      { top: 271, right: 24, bottom: 24, left: 24 },
      -10,
    );
    const full = paddedFitZoom(
      city,
      { width: 390, height: 844 },
      { top: 230, right: 50, bottom: 190, left: 50 },
      -10,
    );
    expect(strip).not.toBeNull();
    expect(full).not.toBeNull();
    expect(narrowCityZoom(strip ?? 0, full, true)).toBe(full);
    expect(narrowCityZoom(12, full, false)).toBe(12);
  });
});

describe("zoomOutLimit", () => {
  const city: [[number, number], [number, number]] = [
    [8.45, 47.32],
    [8.58, 47.43],
  ];
  const padding = { top: 290, right: 160, bottom: 230, left: 160 };

  it("uses one zoom, so the slack axis matches the viewport", () => {
    const wide: [[number, number], [number, number]] = [
      [8.2, 47.37],
      [8.8, 47.38],
    ];
    const viewport = { width: 1200, height: 800 };
    const pad = { top: 40, right: 40, bottom: 40, left: 40 };
    const [[west, south], [east, north]] = zoomOutLimit(wide, viewport, pad);
    const mx = (lng: number) => (lng + 180) / 360;
    const my = (lat: number) => {
      const rad = (lat * Math.PI) / 180;
      return (1 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI) / 2;
    };
    expect((mx(east) - mx(west)) / (my(south) - my(north))).toBeCloseTo(
      viewport.width / viewport.height,
      2,
    );
    // why: padding / inner on the short axis alone would stop above this.
    expect(north).toBeGreaterThan(47.5);
    expect(west).toBeLessThan(8.2);
    expect(east).toBeGreaterThan(8.8);
  });

  it("matches the padded fullscreen view and leaves a far pin outside", () => {
    const [[west, south], [east, north]] = zoomOutLimit(
      city,
      { width: 1440, height: 900 },
      padding,
    );
    expect(west).toBeLessThan(8.45);
    expect(east).toBeGreaterThan(8.58);
    expect(south).toBeLessThan(47.32);
    expect(north).toBeGreaterThan(47.43);
    // The known mislocated Aktivität sits near 47.948° N.
    expect(north).toBeLessThan(47.9);
  });

  it("still covers the city when the camera is turned", () => {
    const [[west, south], [east, north]] = zoomOutLimit(
      city,
      { width: 1440, height: 900 },
      padding,
      78,
    );
    expect(west).toBeLessThan(8.45);
    expect(east).toBeGreaterThan(8.58);
    expect(south).toBeLessThan(47.32);
    expect(north).toBeGreaterThan(47.43);
    expect(north).toBeLessThan(47.9);
  });

  it("does not explode when the viewport cannot hold the padding", () => {
    const [[, south], [, north]] = zoomOutLimit(
      city,
      { width: 1440, height: 400 },
      padding,
    );
    expect(north - south).toBeCloseTo((47.43 - 47.32) * 1.24);
  });
});
