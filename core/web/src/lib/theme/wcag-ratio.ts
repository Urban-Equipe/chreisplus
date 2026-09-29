/** WCAG 2.2 non-text contrast (SC 1.4.11). */
export const UI_MIN_RATIO = 3;

export function parseRgb(hex: string): [number, number, number] {
  const h = hex.slice(1);
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function channelLuminance(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.2 relative luminance. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseRgb(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

/**
 * WCAG 2.2 contrast ratio (1..21). APCA alone does not express the ratio
 * thresholds of SC 1.4.3 (text) and SC 1.4.11 (non-text/focus indicators),
 * so both metrics are gated side by side.
 */
export function contrastRatio(aHex: string, bHex: string): number {
  const a = relativeLuminance(aHex);
  const b = relativeLuminance(bHex);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** Ink when it clears the non-text minimum, otherwise paper. */
export function uiOnFill(fill: string, ink: string, paper: string): string {
  return contrastRatio(ink, fill) >= UI_MIN_RATIO ? ink : paper;
}
