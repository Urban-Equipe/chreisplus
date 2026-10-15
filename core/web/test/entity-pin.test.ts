import { describe, expect, it } from "vitest";
import {
  categoryPinImageId,
  cssColorToHex,
  entityPinImageId,
  entityPinSymbolLayer,
  layerAboveId,
  parseCategoryIconUrls,
  parseEntityIconUrls,
  pinImageIdFor,
  recolorEntitySvg,
  soleEntityType,
} from "../src/lib/karte/entity-pin";

const SILHOUETTE = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200pt" height="1200pt" viewBox="0 0 1200 1200" xmlns="http://www.w3.org/2000/svg">
 <path d="m10 10h20v20h-20z"/>
</svg>`;

describe("entity pin icons", () => {
  it("recolors silhouette paths and sizes the svg for the retina bitmap", () => {
    const painted = recolorEntitySvg(SILHOUETTE, "#F1471D");
    expect(painted).toContain('fill="#F1471D"');
    expect(painted).toContain('width="72"');
    expect(painted).toContain('height="72"');
    expect(painted).not.toContain("1200pt");
    const white = recolorEntitySvg(
      SILHOUETTE.replace("<path ", '<path fill="#fff" '),
      "#305C13",
    );
    expect(white).toContain('fill="#305C13"');
    expect(white).not.toContain('fill="#fff"');
  });

  it("accepts computed rgb marker colours", () => {
    expect(cssColorToHex("rgb(241, 71, 29)")).toBe("#f1471d");
    expect(cssColorToHex("#305C13")).toBe("#305C13");
    expect(cssColorToHex("ink")).toBeNull();
  });

  it("draws a single pin as the entity icon and keeps clusters on their own layer", () => {
    expect(entityPinImageId("treffpunkt")).toBe("entity-pin-treffpunkt");
    expect(
      entityPinSymbolLayer("aktivitaet", "pins-aktivitaet", [30, -22], true),
    ).toMatchObject({
      id: "unclustered-aktivitaet",
      type: "symbol",
      source: "pins-aktivitaet",
      filter: ["!", ["has", "point_count"]],
      layout: {
        "icon-image": "entity-pin-aktivitaet",
        "icon-allow-overlap": true,
      },
      paint: {
        "icon-translate": [30, -22],
        "icon-translate-anchor": "viewport",
      },
    });
    expect(
      entityPinSymbolLayer("ressource", "pins-ressource", [0, 0], false).filter,
    ).toBeUndefined();
  });

  it("replaces a circle pin without covering the layers above it", () => {
    const layers = [
      "clusters-treffpunkt",
      "cluster-count-treffpunkt",
      "unclustered-treffpunkt",
      "clusters-ressource",
      "unclustered-ressource",
      "unclustered-aktivitaet",
    ];
    expect(layerAboveId(layers, "unclustered-treffpunkt")).toBe(
      "clusters-ressource",
    );
    expect(layerAboveId(layers, "unclustered-aktivitaet")).toBeUndefined();
    expect(layerAboveId(layers, "missing")).toBeUndefined();
  });

  it("keeps only same-origin entity icon urls", () => {
    expect(
      parseEntityIconUrls(
        JSON.stringify({
          aktivitaet: "/theme-assets/icons/aktivitaet.svg",
          ressource: "https://evil.example/ressource.svg",
          treffpunkt: "/theme-assets/icons/treffpunkt.svg",
          extra: "/theme-assets/icons/essen.svg",
        }),
      ),
    ).toEqual({
      aktivitaet: "/theme-assets/icons/aktivitaet.svg",
      treffpunkt: "/theme-assets/icons/treffpunkt.svg",
    });
    expect(parseEntityIconUrls("not-json")).toEqual({});
  });

  it("uses a category icon on a single-type map and the type mark when the category is missing", () => {
    expect(
      soleEntityType([
        { properties: { entitaet: "treffpunkt" } },
        { properties: { entitaet: "treffpunkt" } },
      ]),
    ).toBe("treffpunkt");
    expect(
      soleEntityType([
        { properties: { entitaet: "treffpunkt" } },
        { properties: { entitaet: "aktivitaet" } },
      ]),
    ).toBeNull();
    expect(soleEntityType([])).toBeNull();
    expect(categoryPinImageId("essen")).toBe("category-pin-essen");
    const loaded = new Set(["essen"]);
    expect(pinImageIdFor("essen", loaded, "entity-pin-treffpunkt")).toBe(
      "category-pin-essen",
    );
    expect(pinImageIdFor("treffen", loaded, "entity-pin-treffpunkt")).toBe(
      "entity-pin-treffpunkt",
    );
    expect(pinImageIdFor(undefined, loaded, null)).toBeNull();
  });

  it("keeps category icon urls and drops entity marks and foreign urls", () => {
    expect(
      parseCategoryIconUrls(
        JSON.stringify({
          essen: "/theme-assets/icons/essen.svg",
          treffen: "https://evil.example/treffen.svg",
          treffpunkt: "/theme-assets/icons/treffpunkt.svg",
          "freiwillig-engagieren": "/theme-assets/icons/freiwillig.svg",
          "../x": "/theme-assets/icons/x.svg",
        }),
      ),
    ).toEqual({
      essen: "/theme-assets/icons/essen.svg",
      "freiwillig-engagieren": "/theme-assets/icons/freiwillig.svg",
    });
    expect(parseCategoryIconUrls("{")).toEqual({});
  });
});
