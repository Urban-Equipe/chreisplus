/**
 * Pure placement of the map pin card (DESIGN.md, «Map selection»).
 * Coordinates are CSS pixels, origin top left. No DOM.
 */

const STEM_LENGTH = 48;
const DOCK_MARGIN = 16;

export type AuswahlPlacement = {
  mode: "anchored" | "docked";
  side?: "right" | "left";
  /** Position of the card after the pan has been applied. */
  left: number;
  top: number;
  stem?: { x: number; w: number };
  /** Marker shift on screen (positive dx right, positive dy down). */
  pan?: { dx: number; dy: number };
};

export function placeAuswahl(args: {
  marker: { x: number; y: number; r: number };
  card: { w: number; h: number };
  viewport: { w: number; h: number };
  insets: { top: number; bottom: number };
  wide: boolean;
}): AuswahlPlacement {
  const { marker, card, viewport, insets, wide } = args;
  const { x, y, r } = marker;

  if (!wide) {
    const top = viewport.h - insets.bottom - DOCK_MARGIN - card.h;
    const dy = fitDy(y, r, insets.top, top);
    return withPan({ mode: "docked", left: DOCK_MARGIN, top }, 0, dy);
  }

  const dy = fitDy(y, r, insets.top, viewport.h - insets.bottom);
  const my = y + dy;

  const spaceRight = viewport.w - (x + r);
  const spaceLeft = x - r;
  const need = card.w + STEM_LENGTH;
  const right =
    spaceRight >= need || (spaceLeft < need && spaceRight >= spaceLeft);

  const rawLeft = right ? x + r + STEM_LENGTH : x - r - STEM_LENGTH - card.w;
  const left = clamp(rawLeft, 0, viewport.w - card.w);

  const maxTop = viewport.h - insets.bottom - card.h;
  const top =
    maxTop < insets.top
      ? insets.top
      : clamp(my - card.h / 2, insets.top, maxTop);

  const placement: AuswahlPlacement = right
    ? {
        mode: "anchored",
        side: "right",
        left,
        top,
        stem: { x: x + r, w: left - (x + r) },
      }
    : {
        mode: "anchored",
        side: "left",
        left,
        top,
        stem: { x: left + card.w, w: x - r - (left + card.w) },
      };
  return withPan(placement, 0, dy);
}

/**
 * Smallest vertical shift that puts the circle fully inside [from, to].
 * If the strip is too short for the circle, align to `from + r`.
 */
function fitDy(y: number, r: number, from: number, to: number): number {
  if (to - from < 2 * r) return from + r - y;
  if (y - r < from) return from - (y - r);
  if (y + r > to) return to - (y + r);
  return 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

function withPan(
  p: AuswahlPlacement,
  dx: number,
  dy: number,
): AuswahlPlacement {
  if (dx === 0 && dy === 0) return p;
  return { ...p, pan: { dx: dx || 0, dy: dy || 0 } };
}
