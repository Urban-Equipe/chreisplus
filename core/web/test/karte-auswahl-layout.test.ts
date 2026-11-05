import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { placeAuswahl } from "../src/lib/karte/auswahl-layout";

const css = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "../src/styles/karte-auswahl.css",
  ),
  "utf8",
);

const karteCss = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../src/styles/karte.css"),
  "utf8",
);

const WIDE = {
  viewport: { w: 1200, h: 800 },
  insets: { top: 246, bottom: 120 },
  card: { w: 340, h: 280 },
  wide: true,
};

const NARROW = {
  viewport: { w: 390, h: 800 },
  insets: { top: 262, bottom: 80 },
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
    const res = placeAuswahl({ ...WIDE, marker: { x: 400, y: 280, r: 9 } });
    // why: fullscreen top inset matches fade end at 246px, not solid paper at 200px.
    expect(res.top).toBe(246);
    expect(res.top).toBeGreaterThanOrEqual(WIDE.insets.top);
    expect(res.side).toBe("right");
    expect(res.left).toBe(457);
    expect(res.pan).toBeUndefined();
  });

  it("docks the card above the filter bar on narrow screens", () => {
    const res = placeAuswahl({ ...NARROW, marker: { x: 180, y: 280, r: 9 } });
    expect(res).toEqual({ mode: "docked", left: 16, top: 304 });
    expect(res.top + NARROW.card.h + 16).toBeLessThanOrEqual(
      NARROW.viewport.h - NARROW.insets.bottom,
    );
    expect(res.side).toBeUndefined();
    expect(res.stem).toBeUndefined();
    expect(res.pan).toBeUndefined();
  });

  it("pans the marker out of the top gradient", () => {
    const res = placeAuswahl({ ...WIDE, marker: { x: 400, y: 100, r: 9 } });
    expect(res.top).toBeGreaterThanOrEqual(WIDE.insets.top);
    expect(res).toEqual({
      mode: "anchored",
      side: "right",
      left: 457,
      top: 246,
      stem: { x: 409, w: 48 },
      pan: { dx: 0, dy: 155 },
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

  it("keeps a marker below the docked card in the free band above it", () => {
    const viewport = { w: 390, h: 800 };
    const insets = { top: 262, bottom: 72 };
    const card = { w: 358, h: 200 };
    const marker = { x: 180, y: 560, r: 9 };
    const res = placeAuswahl({
      marker,
      card,
      viewport,
      insets,
      wide: false,
    });
    expect(res.mode).toBe("docked");
    expect(res.top).toBe(800 - insets.bottom - 16 - card.h);
    const shiftedY = marker.y + (res.pan?.dy ?? 0);
    expect(shiftedY).toBeGreaterThan(insets.top);
    expect(shiftedY).toBeLessThan(res.top);
  });

  it("joins the stem to the card on the right at the selected outer edge", () => {
    const marker = { x: 400, y: 400, r: 21 };
    const res = placeAuswahl({ ...WIDE, marker });
    const stem = res.stem;
    expect(stem).toBeDefined();
    if (!stem) return;
    expect(stem.x).toBe(marker.x + marker.r);
    expect(stem.x + stem.w).toBe(res.left);
  });

  it("joins the stem to the card on the left at the selected outer edge", () => {
    const marker = { x: 1000, y: 400, r: 21 };
    const res = placeAuswahl({ ...WIDE, marker });
    const stem = res.stem;
    expect(stem).toBeDefined();
    if (!stem) return;
    expect(stem.x + stem.w).toBe(marker.x - marker.r);
    expect(stem.x).toBe(res.left + WIDE.card.w);
  });
});

describe("mobile map chrome while a card is open", () => {
  it("hides attribution and enlarge below 64rem when a pin card is open", () => {
    expect(karteCss).toMatch(
      /@media\s*\(\s*max-width:\s*63\.999rem\s*\)[\s\S]*\.karte-wrap--vollbild:has\(\.karte-auswahl:not\(\[hidden\]\)\)[\s\S]*\.karte-attribution[\s\S]*display:\s*none/,
    );
    expect(karteCss).toMatch(
      /@media\s*\(\s*max-width:\s*63\.999rem\s*\)[\s\S]*\.karte-wrap--vollbild:has\(\.karte-auswahl:not\(\[hidden\]\)\)[\s\S]*\.karte-streifen__weit[\s\S]*display:\s*none/,
    );
  });

  it("hides attribution and enlarge below 64rem when an Ort-Karte is open", () => {
    expect(karteCss).toMatch(
      /@media\s*\(\s*max-width:\s*63\.999rem\s*\)[\s\S]*\.karte-wrap--vollbild:has\(\[data-ort-karte\]\)[\s\S]*\.karte-attribution[\s\S]*display:\s*none/,
    );
    expect(karteCss).toMatch(
      /@media\s*\(\s*max-width:\s*63\.999rem\s*\)[\s\S]*\.karte-wrap--vollbild:has\(\[data-ort-karte\]\)[\s\S]*\.karte-streifen__weit[\s\S]*display:\s*none/,
    );
  });

  it("does not hide attribution or enlarge from 64rem with a card open", () => {
    const wideBlocks = [
      ...karteCss.matchAll(
        /@media\s*\(\s*min-width:\s*64rem\s*\)\s*\{([\s\S]*?)\n\}/g,
      ),
    ].map((m) => m[1] ?? "");
    for (const block of wideBlocks) {
      expect(block).not.toMatch(
        /\.karte-wrap--vollbild:has\(\.karte-auswahl:not\(\[hidden\]\)\)/,
      );
      expect(block).not.toMatch(
        /\.karte-wrap--vollbild:has\(\[data-ort-karte\]\)/,
      );
    }
  });
});

describe("karte-auswahl stem styles", () => {
  it("draws the desktop stem as 2px ink", () => {
    const block = /\.karte-auswahl__steg\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).toContain("block-size: 2px");
    expect(block).toMatch(/background:\s*var\(--color-ink/);
  });
});
