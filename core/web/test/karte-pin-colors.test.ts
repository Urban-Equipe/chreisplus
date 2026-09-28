import { describe, expect, it } from "vitest";
import {
  resolveMapPinColors,
  unclusteredPinPaint,
} from "../src/lib/karte/pin-colors";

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
      fill: "#231F20",
      stroke: "#FFFFFF",
    });
  });
});

describe("unclusteredPinPaint", () => {
  it("paints each entity type with its marker colour", () => {
    const read = (property: string) =>
      ({
        "--color-type-aktivitaet-marker": "#F1471D",
        "--color-type-aktivitaet-marker-text": "#231F20",
        "--color-type-ressource-marker": "#305C13",
        "--color-type-ressource-marker-text": "#FFFFFF",
        "--color-type-treffpunkt-marker": "#F9A70D",
        "--color-type-treffpunkt-marker-text": "#231F20",
      })[property] ?? "";
    expect(unclusteredPinPaint(read, "#231F20", "#FFFFFF")).toEqual({
      "circle-color": [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        "#F1471D",
        "ressource",
        "#305C13",
        "treffpunkt",
        "#F9A70D",
        "#231F20",
      ],
      "circle-stroke-color": [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        "#231F20",
        "ressource",
        "#FFFFFF",
        "treffpunkt",
        "#231F20",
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
