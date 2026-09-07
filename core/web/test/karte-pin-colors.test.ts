import { describe, expect, it } from "vitest";
import { resolveMapPinColors } from "../src/lib/karte/pin-colors";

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

  it("uses hardcoded fallbacks when theme tokens are missing", () => {
    expect(resolveMapPinColors()).toEqual({
      fill: "#24566f",
      stroke: "#231F20",
    });
  });
});
