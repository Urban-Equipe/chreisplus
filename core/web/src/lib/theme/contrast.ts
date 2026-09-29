import { APCAcontrast, sRGBtoY } from "apca-w3";
import { contrastRatio, parseRgb, relativeLuminance } from "./wcag-ratio";

export { contrastRatio, parseRgb, relativeLuminance };

export function toHex(r: number, g: number, b: number): string {
  const c = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function mixToward(from: string, toward: string, t: number): string {
  const a = parseRgb(from);
  const b = parseRgb(toward);
  return toHex(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

/** APCA lightness contrast, absolute value. */
export function absLc(textHex: string, bgHex: string): number {
  const textY = sRGBtoY(parseRgb(textHex));
  const bgY = sRGBtoY(parseRgb(bgHex));
  const lc = APCAcontrast(textY, bgY);
  return Math.abs(Number(lc));
}
