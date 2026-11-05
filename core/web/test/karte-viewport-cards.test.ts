import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { describe, expect, it } from "vitest";
import {
  applyViewportCardFilter,
  idsInPolygon,
  viewportFadePx,
  viewportRing,
} from "../src/lib/karte/viewport-cards";
import { webRoot } from "./helpers/build-harness";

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

/** Trapezoid narrower at the top (tilted viewport). */
const TRAPEZOID_RING: [number, number][] = [
  [8.5, 47.4],
  [8.6, 47.4],
  [8.7, 47.3],
  [8.4, 47.3],
];

describe("viewportFadePx", () => {
  it("returns 0 in fullscreen", () => {
    expect(viewportFadePx(800, true)).toBe(0);
    expect(viewportFadePx(1200, true)).toBe(0);
  });

  it("returns 246 when the strip is at least 64rem wide", () => {
    expect(viewportFadePx(1024, false)).toBe(246);
    expect(viewportFadePx(2000, false)).toBe(246);
  });

  it("returns 262 on a narrow strip", () => {
    expect(viewportFadePx(1023, false)).toBe(262);
  });
});

describe("viewportRing", () => {
  it("unprojects the four corners with the top edge shifted by fadePx", () => {
    const calls: [number, number][] = [];
    const map = {
      getCanvas: () => ({ width: 800, height: 600 }),
      unproject(point: [number, number]) {
        calls.push(point);
        const [x, y] = point;
        return { lng: x / 100, lat: y / 100 };
      },
    };
    const ring = viewportRing(map, 246);
    expect(calls).toEqual([
      [0, 246],
      [800, 246],
      [800, 600],
      [0, 600],
    ]);
    expect(ring).toEqual([
      [0, 2.46],
      [8, 2.46],
      [8, 6],
      [0, 6],
    ]);
  });

  it("unprojects CSS pixels when the canvas buffer is device pixels", () => {
    const calls: [number, number][] = [];
    const map = {
      getCanvas: () => ({
        width: 1600,
        height: 1200,
        clientWidth: 800,
        clientHeight: 600,
      }),
      unproject(point: [number, number]) {
        calls.push(point);
        const [x, y] = point;
        return { lng: x / 100, lat: y / 100 };
      },
    };
    viewportRing(map, viewportFadePx(800, false));
    expect(calls).toEqual([
      [0, 262],
      [800, 262],
      [800, 600],
      [0, 600],
    ]);
  });
});

describe("idsInPolygon", () => {
  it("includes a point inside the trapezoid ring", () => {
    const ids = idsInPolygon(
      collection(point("inside", 8.55, 47.35)),
      TRAPEZOID_RING,
    );
    expect([...ids]).toEqual(["inside"]);
  });

  it("excludes a point in the lon/lat bbox but outside the trapezoid", () => {
    const ids = idsInPolygon(
      collection(point("outside_trap", 8.45, 47.39)),
      TRAPEZOID_RING,
    );
    expect(ids.size).toBe(0);
  });

  it("excludes a point outside the ring bounding box", () => {
    const ids = idsInPolygon(
      collection(point("far", 8.2, 47.35)),
      TRAPEZOID_RING,
    );
    expect(ids.size).toBe(0);
  });

  it("includes a point on the polygon boundary", () => {
    const ids = idsInPolygon(
      collection(point("on_top", 8.55, 47.4)),
      TRAPEZOID_RING,
    );
    expect([...ids]).toEqual(["on_top"]);
  });

  it("skips missing ids, non-finite coordinates, and non-Point geometries", () => {
    const ids = idsInPolygon(
      collection(
        point(undefined, 8.55, 47.35),
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [Number.NaN, 47.35] },
          properties: { id: "bad" },
        },
        {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [8.55, 47.35],
              [8.56, 47.36],
            ],
          },
          properties: { id: "line" },
        },
        point("ok", 8.55, 47.35),
      ),
      TRAPEZOID_RING,
    );
    expect([...ids]).toEqual(["ok"]);
  });
});

type FakeItem = {
  hidden: boolean;
  getAttribute(name: string): string | null;
};

function fakeList(ids: string[]): {
  list: HTMLElement;
  items: FakeItem[];
  emptyNote: { hidden: boolean };
} {
  const items: FakeItem[] = ids.map((id) => ({
    hidden: false,
    getAttribute(name: string) {
      return name === "data-entity-id" ? id : null;
    },
  }));
  const list = {
    querySelectorAll(selector: string) {
      return selector === "li[data-entity-id]" ? items : [];
    },
  };
  return {
    list: list as unknown as HTMLElement,
    items,
    emptyNote: { hidden: true },
  };
}

describe("applyViewportCardFilter", () => {
  const pinIds = new Set(["tp_park", "ak_woche"]);

  it("hides a geo card whose pin is outside the viewport", () => {
    const { list, items, emptyNote } = fakeList(["tp_park"]);
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(items[0]?.hidden).toBe(true);
  });

  it("shows a geo card whose pin is in bounds", () => {
    const { list, items, emptyNote } = fakeList(["tp_park"]);
    items[0]!.hidden = true;
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(["tp_park"]),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(items[0]?.hidden).toBe(false);
  });

  it("keeps pinless cards visible when no pins are in bounds", () => {
    const { list, items, emptyNote } = fakeList(["ak_online"]);
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(items[0]?.hidden).toBe(false);
    expect(emptyNote.hidden).toBe(true);
  });

  it("shows the empty note only when every card is hidden", () => {
    const { list, items, emptyNote } = fakeList(["tp_park", "ak_woche"]);
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(items.every((item) => item.hidden)).toBe(true);
    expect(emptyNote.hidden).toBe(false);
  });

  it("hides the empty note when at least one card remains", () => {
    const { list, emptyNote } = fakeList(["tp_park", "ak_online"]);
    emptyNote.hidden = false;
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(emptyNote.hidden).toBe(true);
  });

  it("leaves the empty note hidden when the list has no entity cards", () => {
    const { list, emptyNote } = fakeList([]);
    emptyNote.hidden = false;
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(emptyNote.hidden).toBe(true);
  });
});

describe("viewport card markup", () => {
  it("puts entity id on the card list item", () => {
    const component = readFileSync(
      join(webRoot, "src/components/EntryCard.astro"),
      "utf8",
    );
    expect(component).toContain("data-entity-id={model.id}");
  });

  it("keeps a hidden list item off the map card grid", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    expect(css).toMatch(
      /\.eintrags-liste > li\[hidden\]\s*\{\s*display:\s*none;/,
    );
  });

  it("ships a hidden viewport empty note on the map page list", () => {
    const page = readFileSync(
      join(webRoot, "src/components/KarteSeite.astro"),
      "utf8",
    );
    expect(page).toContain("data-karte-liste");
    expect(page).not.toContain("data-karte-zurueck");
    expect(page).toContain("data-karte-leerer-ausschnitt");
    expect(page).toContain("Keine Einträge in diesem Kartenausschnitt.");
    expect(page).toContain('aria-live="polite"');
    expect(page).toMatch(
      /<p hidden data-karte-leerer-ausschnitt aria-live="polite">/,
    );
  });

  it("passes the list and empty note into mountKarte", () => {
    const karte = readFileSync(
      join(webRoot, "src/components/Karte.astro"),
      "utf8",
    );
    expect(karte).toContain("[data-karte-liste]");
    expect(karte).toContain("[data-karte-leerer-ausschnitt]");
    expect(karte).toContain("list,");
    expect(karte).toContain("emptyNote");
  });

  it("keeps viewport helpers free of MapLibre", () => {
    const helper = readFileSync(
      join(webRoot, "src/lib/karte/viewport-cards.ts"),
      "utf8",
    );
    expect(helper).not.toMatch(/maplibre-gl/);
  });

  it("syncs cards from bounds after idle, then on moveend and resize", () => {
    const client = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(client).toContain("idsInPolygon");
    expect(client).toContain("viewportRing");
    expect(client).toContain("viewportFadePx");
    expect(client).toContain("canvasCssSize");
    expect(client).not.toContain("getBounds");
    expect(client).toContain("applyViewportCardFilter");
    expect(client).not.toContain("revealPinnedCard");
    expect(client).toContain('map.once("idle"');
    expect(client).toContain('map.on("moveend"');
    expect(client).toContain('map.on("resize"');
    expect(client).not.toMatch(/map\.on\(\s*["']move["']/);
  });
});
