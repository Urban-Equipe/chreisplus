const FALLBACK_PIN = "#24566f";
const FALLBACK_INK = "#231F20";

export function resolveMapPinColors(
  pinColor?: string,
  pinStrokeColor?: string,
  cssTreffpunkt?: string,
  cssInk?: string,
): { fill: string; stroke: string } {
  const fill = pinColor?.trim() || cssTreffpunkt?.trim() || FALLBACK_PIN;
  const stroke =
    pinStrokeColor?.trim() || cssInk?.trim() || FALLBACK_INK;
  return { fill, stroke };
}
