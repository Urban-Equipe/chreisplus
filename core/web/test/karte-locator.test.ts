import type { FeatureCollection } from "geojson";
import { describe, expect, it } from "vitest";

import {
  karteAddsClusterUi,
  pinSourceOptions,
  zoomAfterFit,
  zoomForDefaultView,
} from "../src/scripts/karte-client";

const empty: FeatureCollection = { type: "FeatureCollection", features: [] };

describe("locator vs browse map mode", () => {
  it("disables clustering for locator and keeps browse cluster radius", () => {
    expect(pinSourceOptions(empty, "locator")).toEqual({
      type: "geojson",
      data: empty,
      cluster: false,
    });
    expect(pinSourceOptions(empty, "browse")).toEqual({
      type: "geojson",
      data: empty,
      cluster: true,
      clusterMaxZoom: 14,
      clusterRadius: 40,
    });
  });

  it("skips cluster layers and pin popups in locator mode", () => {
    expect(karteAddsClusterUi("locator")).toBe(false);
    expect(karteAddsClusterUi("browse")).toBe(true);
  });

  it("does not apply the city zoom pullback in locator mode", () => {
    expect(zoomAfterFit(12, "locator")).toBe(12);
    expect(zoomAfterFit(12, "browse")).toBe(zoomForDefaultView(12));
    expect(zoomAfterFit(12, "browse")).toBe(10);
  });
});
