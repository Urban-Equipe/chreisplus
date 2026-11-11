/**
 * Eintrags-Karte fallback (DESIGN.md, «Cards»): the smiley from the logo,
 * taken apart into the smile and the plus, in one of six arrangements.
 * Shared by the server-rendered card and the map pin card, so it carries no
 * other imports.
 */

/** Smile: the lower half of a circle, radius 15.5, in the logo's own units (stroke 3). */
export const SMILE_PATH = "M-15.5 0A15.5 15.5 0 0 0 15.5 0";
/** Plus: two arms of 2 × 5.585, same units and stroke. */
export const PLUS_PATH = "M-5.585 0H5.585M0 -5.585V5.585";

export type SmileyArrangement = {
  /** x, y, scale, rotation in degrees, on the 300 × 200 media box. */
  smile: readonly [number, number, number, number];
  /** x, y, scale on the 300 × 200 media box. */
  plus: readonly [number, number, number];
};

/** From the sketch sheet of November 2026. The media is 3:2, so 300 × 200. */
export const SMILEY_ARRANGEMENTS: readonly SmileyArrangement[] = [
  { smile: [132, 123, 5.83, -40], plus: [118, 52, 5.87] },
  { smile: [144, 59, 7.28, 0], plus: [184, -19, 7.28] },
  { smile: [167, 139, 7.28, 41], plus: [224, 100, 7.28] },
  { smile: [231, 136, 8.16, 51], plus: [249, 176, 5.87] },
  { smile: [199, 101, 7.28, 0], plus: [265, 61, 7.28] },
  { smile: [134, 92, 5.78, -29], plus: [80, 57, 5.24] },
];

export type SmileyLayout = 1 | 2 | 3 | 4 | 5 | 6;

/** Stable 32-bit hash of an entity id. Same hash as cardCircleLayout. */
export function smileyHash(entityId: string): number {
  let hash = 0;
  for (let index = 0; index < entityId.length; index++) {
    hash = (Math.imul(hash, 31) + entityId.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/** One of six arrangements, stable for an entity. */
export function cardSmileyLayout(entityId: string): SmileyLayout {
  return ((smileyHash(entityId) % SMILEY_ARRANGEMENTS.length) +
    1) as SmileyLayout;
}

/**
 * The fallback mark as SVG markup. Colours come from --card-smile and
 * --card-plus in liste.css; the strokes scale with each piece, never fixed.
 */
export function smileySvg(layout: SmileyLayout): string {
  const arrangement = SMILEY_ARRANGEMENTS[layout - 1] ?? SMILEY_ARRANGEMENTS[0];
  const [sx, sy, ss, sr] = arrangement.smile;
  const [px, py, ps] = arrangement.plus;
  return [
    '<svg class="entry-card__smiley" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">',
    `<g transform="translate(${sx} ${sy}) rotate(${sr}) scale(${ss})"><path class="entry-card__smile" d="${SMILE_PATH}"/></g>`,
    `<g transform="translate(${px} ${py}) scale(${ps})"><path class="entry-card__plus" d="${PLUS_PATH}"/></g>`,
    "</svg>",
  ].join("");
}
