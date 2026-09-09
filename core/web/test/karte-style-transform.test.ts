import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { transformStyleWithLocalPmtiles } from "../src/scripts/karte-client";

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
