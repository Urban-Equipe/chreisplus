import type { Feature, FeatureCollection, Geometry } from "geojson";
import { describe, expect, it } from "vitest";
import {
  idsInBounds,
  type ViewportBounds,
} from "../src/lib/karte/viewport-cards";

const ZURICH: ViewportBounds = {
  west: 8.5,
  south: 47.3,
  east: 8.6,
  north: 47.4,
};

function point(
  id: string | undefined,
  lon: number,
  lat: number,
): Feature<Geometry> {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [lon, lat] },
    properties: id === undefined ? {} : { id },
  };
}

function collection(...features: Feature<Geometry>[]): FeatureCollection {
  return { type: "FeatureCollection", features };
}

describe("idsInBounds", () => {
  it("includes a pin strictly inside the box", () => {
    const ids = idsInBounds(collection(point("tp_park", 8.54, 47.38)), ZURICH);
    expect([...ids]).toEqual(["tp_park"]);
  });

  it("excludes a pin strictly outside the box", () => {
    const ids = idsInBounds(collection(point("tp_far", 8.7, 47.38)), ZURICH);
    expect(ids.size).toBe(0);
  });

  it("includes pins on west, east, south, and north edges", () => {
    const ids = idsInBounds(
      collection(
        point("west", 8.5, 47.35),
        point("east", 8.6, 47.35),
        point("south", 8.55, 47.3),
        point("north", 8.55, 47.4),
      ),
      ZURICH,
    );
    expect(ids).toEqual(new Set(["west", "east", "south", "north"]));
  });

  it("keeps only the inside pin when two features are passed", () => {
    const ids = idsInBounds(
      collection(point("in", 8.54, 47.38), point("out", 8.4, 47.38)),
      ZURICH,
    );
    expect([...ids]).toEqual(["in"]);
  });

  it("returns an empty set for an empty FeatureCollection", () => {
    expect(idsInBounds(collection(), ZURICH).size).toBe(0);
  });

  it("returns an empty set when the box contains nothing", () => {
    const ids = idsInBounds(
      collection(point("tp_park", 8.54, 47.38)),
      { west: 0, south: 0, east: 1, north: 1 },
    );
    expect(ids.size).toBe(0);
  });

  it("skips missing ids, non-finite coordinates, and non-Point geometries", () => {
    const ids = idsInBounds(
      collection(
        point(undefined, 8.54, 47.38),
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [Number.NaN, 47.38] },
          properties: { id: "bad" },
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [8.54, 47.38],
              [8.55, 47.39],
            ],
          },
          properties: { id: "line" },
        },
        point("ok", 8.54, 47.38),
      ),
      ZURICH,
    );
    expect([...ids]).toEqual(["ok"]);
  });
});
