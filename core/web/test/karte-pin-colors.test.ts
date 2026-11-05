import { describe, expect, it } from "vitest";
import {
  mapContainerAriaLabel,
  pinColorsForEntity,
  resolveMapPinColors,
  typeCountsFromFeatures,
  unclusteredPinPaint,
} from "../src/lib/karte/pin-colors";

const themeTypes = {
  aktivitaet: { fill: "#FFF0A0" },
  ressource: { fill: "#AF91B8" },
  treffpunkt: { fill: "#F9A70D" },
};

describe("resolveMapPinColors", () => {
  it("prefers data attributes from Astro over CSS vars", () => {
    expect(
      resolveMapPinColors("#F9A70D", "#231F20", "#A884C1", "#000000"),
    ).toEqual({ fill: "#F9A70D", stroke: "#231F20" });
  });

  it("falls back to CSS vars when data attributes are absent", () => {
    expect(
      resolveMapPinColors(undefined, undefined, "#F9A70D", "#231F20"),
    ).toEqual({
      fill: "#F9A70D",
      stroke: "#231F20",
    });
  });

  it("keeps a monochrome pin visible with an ink fill on a paper stroke", () => {
    expect(resolveMapPinColors()).toEqual({
      fill: "#000000",
      stroke: "#FFFFFF",
    });
  });
});

describe("pinColorsForEntity", () => {
  it("uses each entity type fill with an ink ring", () => {
    const colors = { ink: "#000000", types: themeTypes };
    expect(pinColorsForEntity("aktivitaet", colors)).toEqual({
      pinColor: "#FFF0A0",
      pinStrokeColor: "#000000",
    });
    expect(pinColorsForEntity("ressource", colors)).toEqual({
      pinColor: "#AF91B8",
      pinStrokeColor: "#000000",
    });
    expect(pinColorsForEntity("treffpunkt", colors)).toEqual({
      pinColor: "#F9A70D",
      pinStrokeColor: "#000000",
    });
  });
});

describe("unclusteredPinPaint", () => {
  it("paints every entity type in its type token with an ink ring", () => {
    const read = (property: string) =>
      ({
        "--color-type-aktivitaet": "#FFF0A0",
        "--color-type-ressource": "#AF91B8",
        "--color-type-treffpunkt": "#F9A70D",
        "--color-ink": "#000000",
      })[property] ?? "";
    expect(unclusteredPinPaint(read, "#000000", "#FFFFFF")).toEqual({
      "circle-color": [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        "#FFF0A0",
        "ressource",
        "#AF91B8",
        "treffpunkt",
        "#F9A70D",
        "#000000",
      ],
      "circle-stroke-color": [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        "#000000",
        "ressource",
        "#000000",
        "treffpunkt",
        "#000000",
        "#FFFFFF",
      ],
    });
  });

  it("falls back when a type token is missing", () => {
    const paint = unclusteredPinPaint(() => "  ", "#111111", "#EEEEEE");
    expect(paint["circle-color"]).toContain("#111111");
    expect(paint["circle-stroke-color"]).toContain("#EEEEEE");
  });
});

describe("map accessibility labels", () => {
  it("counts features per type from GeoJSON", () => {
    expect(
      typeCountsFromFeatures({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [0, 0] },
            properties: { entitaet: "treffpunkt" },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [0, 0] },
            properties: { entitaet: "treffpunkt" },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [0, 0] },
            properties: { entitaet: "aktivitaet" },
          },
        ],
      }),
    ).toEqual({ treffpunkt: 2, aktivitaet: 1, ressource: 0 });
  });

  it("names types and counts in German with singular forms", () => {
    expect(
      mapContainerAriaLabel({ treffpunkt: 12, aktivitaet: 3, ressource: 0 }),
    ).toBe("Karte: 12 Treffpunkte, 3 Aktivitäten");
    expect(
      mapContainerAriaLabel({ treffpunkt: 1, aktivitaet: 1, ressource: 1 }),
    ).toBe("Karte: 1 Treffpunkt, 1 Aktivität, 1 Ressource");
  });

  it("falls back to Karte when there are no features", () => {
    expect(
      mapContainerAriaLabel({ treffpunkt: 0, aktivitaet: 0, ressource: 0 }),
    ).toBe("Karte");
  });
});
