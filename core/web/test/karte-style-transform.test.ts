import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import {
  initialCameraOptions,
  transformStyleWithLocalPmtiles,
  ZOOM_OUT_MARGIN,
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

describe("zoomOutLimit", () => {
  it("pads the city a little and leaves a far pin outside", () => {
    const city: [[number, number], [number, number]] = [
      [8.45, 47.32],
      [8.58, 47.43],
    ];
    const [[west, south], [east, north]] = zoomOutLimit(city);
    const padX = (8.58 - 8.45) * ZOOM_OUT_MARGIN;
    const padY = (47.43 - 47.32) * ZOOM_OUT_MARGIN;
    expect(west).toBeCloseTo(8.45 - padX);
    expect(south).toBeCloseTo(47.32 - padY);
    expect(east).toBeCloseTo(8.58 + padX);
    expect(north).toBeCloseTo(47.43 + padY);
    // The known mislocated Aktivität sits near 47.948° N.
    expect(north).toBeLessThan(47.9);
  });
});
