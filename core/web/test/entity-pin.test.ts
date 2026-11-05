import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import { pinPointUsesSymbolLayer } from "../src/scripts/karte-client";
import { webRoot } from "./helpers/build-harness";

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

  it("keeps symbol pin helpers off the live map layers", () => {
    expect(entityPinImageId("treffpunkt")).toBe("entity-pin-treffpunkt");
    expect(
      entityPinSymbolLayer("aktivitaet", "pins-aktivitaet", [30, -22], true),
    ).toMatchObject({
      id: "unclustered-aktivitaet",
      type: "symbol",
      layout: {
        "icon-image": "entity-pin-aktivitaet",
      },
    });
    expect(pinPointUsesSymbolLayer()).toBe(false);
  });

  it("does not feed symbol icon urls into the live map", () => {
    const astro = readFileSync(
      join(webRoot, "src/components/Karte.astro"),
      "utf8",
    );
    const client = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(astro).not.toContain("data-entity-icons");
    expect(astro).not.toContain("data-category-icons");
    expect(client).not.toContain("entityIcons");
    expect(client).not.toContain("categoryIcons");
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
