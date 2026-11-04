const HEX = /^#([0-9A-Fa-f]{6})$/;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

export const TEXT_ON_PAPER_MIN_LC = 45;
export const TEXT_MIN_RATIO = 4.5;
export const FOCUS_MIN_RATIO = 3;

/** Brand fills are not darkened. Content on a fill is ink. */
export function buildTypeColors(
  fill: string,
  ink: string,
): { fill: string; onFill: string } {
  return { fill, onFill: ink };
}
