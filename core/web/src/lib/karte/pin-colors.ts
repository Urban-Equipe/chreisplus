const FALLBACK_INK = "#231F20";
const FALLBACK_PAPER = "#FFFFFF";

/**
 * Without theme tokens the pin falls back to ink on a paper stroke: the
 * monochrome fallback theme paints ink pins, so an ink stroke would be
 * invisible against them.
 */
export function resolveMapPinColors(
  pinColor?: string,
  pinStrokeColor?: string,
  cssTreffpunkt?: string,
  cssPinStroke?: string,
): { fill: string; stroke: string } {
  const fill = pinColor?.trim() || cssTreffpunkt?.trim() || FALLBACK_INK;
  const stroke =
    pinStrokeColor?.trim() || cssPinStroke?.trim() || FALLBACK_PAPER;
  return { fill, stroke };
}
