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
      fill: "#000000",
      stroke: "#FFFFFF",
    });
  });
});

describe("unclusteredPinPaint", () => {
  it("paints every entity type primary with an ink ring", () => {
    const read = (property: string) =>
      ({
        "--color-primary": "#7DC8E6",
        "--color-ink": "#000000",
      })[property] ?? "";
    expect(unclusteredPinPaint(read, "#000000", "#FFFFFF")).toEqual({
      "circle-color": [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        "#7DC8E6",
        "ressource",
        "#7DC8E6",
        "treffpunkt",
        "#7DC8E6",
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
