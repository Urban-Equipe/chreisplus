import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { describe, expect, it } from "vitest";
import {
  applyViewportCardFilter,
  clickLeavesPinnedCard,
  dismissPinnedCard,
  dismissPinnedCardIfHidden,
  idsInBounds,
  idsInPolygon,
  revealPinnedCard,
  type ViewportBounds,
  viewportFadePx,
  viewportRing,
  viewportStatusText,
} from "../src/lib/karte/viewport-cards";
import { webRoot } from "./helpers/build-harness";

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
    const ids = idsInBounds(collection(point("tp_park", 8.54, 47.38)), {
      west: 0,
      south: 0,
      east: 1,
      north: 1,
    });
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

type FakeNote = {
  textContent: string;
  classList: {
    toggle(name: string, force?: boolean): boolean;
    contains(name: string): boolean;
  };
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
};

function fakeNote(): FakeNote {
  let text = "";
  let live = false;
  const classes = new Set<string>();
  return {
    get textContent() {
      return text;
    },
    set textContent(value: string) {
      text = value;
    },
    classList: {
      toggle(name: string, force?: boolean) {
        const on = force ?? !classes.has(name);
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
      contains(name: string) {
        return classes.has(name);
      },
    },
    hasAttribute(name: string) {
      return name === "aria-live" && live;
    },
    setAttribute(name: string) {
      if (name === "aria-live") live = true;
    },
  };
}

function fakeList(ids: string[]): {
  list: HTMLElement;
  items: FakeItem[];
  emptyNote: FakeNote;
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
    emptyNote: fakeNote(),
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
    expect(emptyNote.classList.contains("visually-hidden")).toBe(true);
    expect(emptyNote.textContent).toBe("1 Eintrag im Ausschnitt.");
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
    expect(emptyNote.classList.contains("visually-hidden")).toBe(false);
    expect(emptyNote.textContent).toBe(viewportStatusText(0));
  });

  it("keeps a count for assistive tech when at least one card remains", () => {
    const { list, emptyNote } = fakeList(["tp_park", "ak_online"]);
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(emptyNote.classList.contains("visually-hidden")).toBe(true);
    expect(emptyNote.textContent).toBe("1 Eintrag im Ausschnitt.");
  });

  it("leaves the status quiet when the list has no entity cards", () => {
    const { list, emptyNote } = fakeList([]);
    applyViewportCardFilter({
      list,
      pinIds,
      inBoundsIds: new Set(),
      emptyNote: emptyNote as unknown as HTMLElement,
    });
    expect(emptyNote.classList.contains("visually-hidden")).toBe(true);
    expect(emptyNote.textContent).toBe("");
  });
});

describe("revealPinnedCard", () => {
  function pinList(ids: string[]) {
    const items = ids.map((id) => {
      const classes = new Set<string>();
      const attrs = new Map<string, string>();
      return {
        hidden: true,
        inert: false,
        classList: {
          add(name: string) {
            classes.add(name);
          },
          remove(name: string) {
            classes.delete(name);
          },
          contains(name: string) {
            return classes.has(name);
          },
        },
        getAttribute(name: string) {
          if (name === "data-entity-id") return id;
          return attrs.get(name) ?? null;
        },
        setAttribute(name: string, value: string) {
          attrs.set(name, value);
        },
        removeAttribute(name: string) {
          attrs.delete(name);
        },
      };
    });
    const list = {
      querySelectorAll(selector: string) {
        if (selector === "li[data-entity-id]") return items;
        if (selector === ".karte-ziel") {
          return items.filter((item) => item.classList.contains("karte-ziel"));
        }
        return [];
      },
    };
    return { list: list as unknown as HTMLElement, items };
  }

  it("reveals the matching card and the return control", () => {
    const { list, items } = pinList(["tp_park", "ak_woche"]);
    const back = { hidden: true };
    const card = revealPinnedCard({
      list,
      id: "ak_woche",
      back: back as unknown as HTMLElement,
    });
    expect(card).toBe(items[1]);
    expect(items[1]?.hidden).toBe(false);
    expect(items[1]?.classList.contains("karte-ziel")).toBe(true);
    expect(items[1]?.inert).toBe(false);
    expect(items[0]?.inert).toBe(true);
    expect(back.hidden).toBe(false);
  });

  it("moves the mark and leaves an unknown id alone", () => {
    const { list, items } = pinList(["tp_park", "ak_woche"]);
    const back = { hidden: true };
    revealPinnedCard({
      list,
      id: "tp_park",
      back: back as unknown as HTMLElement,
    });
    revealPinnedCard({
      list,
      id: "ak_woche",
      back: back as unknown as HTMLElement,
    });
    expect(items[0]?.classList.contains("karte-ziel")).toBe(false);
    expect(items[1]?.classList.contains("karte-ziel")).toBe(true);
    expect(
      revealPinnedCard({
        list,
        id: "missing",
        back: back as unknown as HTMLElement,
      }),
    ).toBeNull();
    expect(back.hidden).toBe(false);
  });

  it("dismiss hides the return control and clears the mark", () => {
    const { list, items } = pinList(["tp_park"]);
    const back = { hidden: true };
    revealPinnedCard({
      list,
      id: "tp_park",
      back: back as unknown as HTMLElement,
    });
    dismissPinnedCard(list, back as unknown as HTMLElement);
    expect(items[0]?.classList.contains("karte-ziel")).toBe(false);
    expect(items[0]?.inert).toBe(false);
    expect(back.hidden).toBe(true);
  });

  it("leaves when the click is outside the pinned card", () => {
    const list = {
      querySelector(selector: string) {
        return selector === ".karte-ziel" ? {} : null;
      },
    };
    const muted = { closest: () => ({ classList: { contains: () => false } }) };
    const pinned = { closest: () => ({ classList: { contains: () => true } }) };
    const gap = { closest: () => null };
    expect(clickLeavesPinnedCard(list, muted)).toBe(true);
    expect(clickLeavesPinnedCard(list, gap)).toBe(true);
    expect(clickLeavesPinnedCard(list, pinned)).toBe(false);
    expect(clickLeavesPinnedCard({ querySelector: () => null }, muted)).toBe(
      false,
    );
  });

  it("drops the pin when the viewport filter hides that card", () => {
    const pinned = {
      hidden: true,
      inert: true,
      classList: { remove() {} },
    };
    const list = {
      querySelector(selector: string) {
        return selector === ".karte-ziel" ? pinned : null;
      },
      querySelectorAll(selector: string) {
        if (selector === ".karte-ziel" || selector === "li[data-entity-id]") {
          return [pinned];
        }
        return [];
      },
    };
    const back = { hidden: false };
    dismissPinnedCardIfHidden(
      list as unknown as HTMLElement,
      back as unknown as HTMLElement,
    );
    expect(pinned.inert).toBe(false);
    expect(back.hidden).toBe(true);
    back.hidden = false;
    pinned.hidden = false;
    dismissPinnedCardIfHidden(
      list as unknown as HTMLElement,
      back as unknown as HTMLElement,
    );
    expect(back.hidden).toBe(false);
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
    expect(page).toContain("data-karte-zurueck");
    expect(page).toContain("Zurück zur Karte");
    expect(page).toContain('href="#chreisplus-karte"');
    expect(page).toContain("data-karte-liste");
    expect(page).toContain(
      'class="visually-hidden" data-karte-leerer-ausschnitt',
    );
    expect(page).not.toContain("hidden data-karte-leerer-ausschnitt");
    expect(viewportStatusText(0)).toBe(
      "Keine Einträge in diesem Kartenausschnitt.",
    );
    expect(viewportStatusText(2)).toBe("2 Einträge im Ausschnitt.");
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
    expect(client).toContain("revealPinnedCard");
    expect(client).toContain("dismissPinnedCardIfHidden");
    const backClick = client.indexOf("dismissPinnedCard(list, back)");
    const reveal = client.indexOf("SITE_HEADER_REVEAL", backClick);
    const scrollBack = client.indexOf(
      "scrollMapTarget(opts.container)",
      backClick,
    );
    expect(reveal).toBeGreaterThan(backClick);
    expect(reveal).toBeLessThan(scrollBack);
    expect(client).toContain('map.once("idle"');
    expect(client).toContain('map.on("moveend"');
    expect(client).toContain('map.on("resize"');
    expect(client).not.toMatch(/map\.on\(\s*["']move["']/);
  });
});
