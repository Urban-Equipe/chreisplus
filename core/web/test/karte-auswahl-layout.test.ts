import { describe, expect, it } from "vitest";

import { placeAuswahl } from "../src/lib/karte/auswahl-layout";

const WIDE = {
  viewport: { w: 1200, h: 800 },
  insets: { top: 200, bottom: 120 },
  card: { w: 340, h: 280 },
  wide: true,
};

const NARROW = {
  viewport: { w: 390, h: 800 },
  insets: { top: 222, bottom: 80 },
  card: { w: 358, h: 400 },
  wide: false,
};

describe("placeAuswahl", () => {
  it("places the card to the right of the marker", () => {
    const res = placeAuswahl({ ...WIDE, marker: { x: 400, y: 400, r: 9 } });
    expect(res).toEqual({
      mode: "anchored",
      side: "right",
      left: 457,
      top: 260,
      stem: { x: 409, w: 48 },
    });
    expect(res.pan).toBeUndefined();
  });

  it("flips to the left when the right side is too narrow", () => {
    const res = placeAuswahl({ ...WIDE, marker: { x: 1000, y: 400, r: 9 } });
    expect(res).toEqual({
      mode: "anchored",
      side: "left",
      left: 603,
      top: 260,
      stem: { x: 943, w: 48 },
    });
    expect(res.pan).toBeUndefined();
  });

  it("clamps the card to the top inset without panning", () => {
    const res = placeAuswahl({ ...WIDE, marker: { x: 400, y: 220, r: 9 } });
    expect(res.top).toBe(200);
    expect(res.side).toBe("right");
    expect(res.left).toBe(457);
    expect(res.pan).toBeUndefined();
  });

  it("docks the card above the filter bar on narrow screens", () => {
    const res = placeAuswahl({ ...NARROW, marker: { x: 180, y: 280, r: 9 } });
    expect(res).toEqual({ mode: "docked", left: 16, top: 304 });
    expect(res.side).toBeUndefined();
    expect(res.stem).toBeUndefined();
    expect(res.pan).toBeUndefined();
  });

  it("pans the marker out of the top gradient", () => {
    const res = placeAuswahl({ ...WIDE, marker: { x: 400, y: 100, r: 9 } });
    expect(res).toEqual({
      mode: "anchored",
      side: "right",
      left: 457,
      top: 200,
      stem: { x: 409, w: 48 },
      pan: { dx: 0, dy: 109 },
    });
  });

  it("pans the marker up when the docked card would cover it", () => {
    const res = placeAuswahl({ ...NARROW, marker: { x: 180, y: 500, r: 9 } });
    expect(res).toEqual({
      mode: "docked",
      left: 16,
      top: 304,
      pan: { dx: 0, dy: -205 },
    });
  });
});
