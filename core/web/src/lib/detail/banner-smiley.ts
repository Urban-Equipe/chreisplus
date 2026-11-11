/**
 * Detail page banner fallback (spec 2026-11-11 «Detailseiten B2», §6): the
 * logo smiley like the Eintrags-Karte, arranged for the wide (1440 × 480) and
 * the narrow (390 × 260) banner. The lower part of the banner sits under the
 * title plate and the aside, so every piece stays in the visible top area.
 * Three arrangements, picked per entity with the card hash (§8.7).
 */
import { PLUS_PATH, SMILE_PATH, smileyHash } from "../liste/card-smiley";

export type BannerPlacement = {
  /** x, y, rotation in degrees, scale, on the banner viewBox. */
  smile: readonly [number, number, number, number];
  /** x, y, scale on the banner viewBox. */
  plus: readonly [number, number, number];
};

export type BannerArrangement = {
  wide: BannerPlacement;
  narrow: BannerPlacement;
};

export const BANNER_VIEWBOX = {
  wide: "0 0 1440 480",
  narrow: "0 0 390 260",
} as const;

/** The first one is the arrangement of the design system's Detail Page card. */
export const BANNER_ARRANGEMENTS: readonly BannerArrangement[] = [
  {
    wide: { smile: [1000, 110, -20, 14], plus: [560, 120, 9] },
    narrow: { smile: [250, 66, -20, 6], plus: [88, 70, 4] },
  },
  {
    wide: { smile: [420, 120, 16, 13], plus: [1080, 96, 10] },
    narrow: { smile: [120, 70, 16, 5.5], plus: [312, 54, 4.5] },
  },
  {
    wide: { smile: [760, 40, 0, 16], plus: [1250, 196, 8] },
    narrow: { smile: [210, 30, 0, 7], plus: [58, 128, 4] },
  },
];

export type BannerLayout = 1 | 2 | 3;

export function bannerSmileyLayout(entityId: string): BannerLayout {
  return ((smileyHash(entityId) % BANNER_ARRANGEMENTS.length) +
    1) as BannerLayout;
}

/** One SVG per size; CSS shows the one that fits (detail-b2.css). */
export function bannerSmileySvg(
  layout: BannerLayout,
  size: keyof typeof BANNER_VIEWBOX,
): string {
  const arrangement = BANNER_ARRANGEMENTS[layout - 1] ?? BANNER_ARRANGEMENTS[0];
  const [sx, sy, sr, ss] = arrangement[size].smile;
  const [px, py, ps] = arrangement[size].plus;
  return [
    `<svg class="detail-banner__smiley detail-banner__smiley--${size}" viewBox="${BANNER_VIEWBOX[size]}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`,
    `<g transform="translate(${sx} ${sy}) rotate(${sr}) scale(${ss})"><path class="detail-banner__smile" d="${SMILE_PATH}"/></g>`,
    `<g transform="translate(${px} ${py}) scale(${ps})"><path class="detail-banner__plus" d="${PLUS_PATH}"/></g>`,
    "</svg>",
  ].join("");
}
