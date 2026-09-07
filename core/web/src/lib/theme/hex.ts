import { absLc } from "./apca-pairs";

const HEX = /^#([0-9A-Fa-f]{6})$/;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

export function parseRgb(hex: string): [number, number, number] {
  const h = hex.slice(1);
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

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

const TEXT_ON_PAPER_MIN = 45;
const MARKER_PAIR_MIN = 60;
const MARKER_MIX_STEPS = 40;
const MIX_STEP = 0.08;

export function ensureTextOnPaper(
  fill: string,
  paper: string,
  ink: string,
): string {
  let candidate = fill;
  for (
    let step = 0;
    step < 24 && absLc(candidate, paper) < TEXT_ON_PAPER_MIN;
    step++
  ) {
    candidate = mixToward(candidate, ink, MIX_STEP);
  }
  if (absLc(candidate, paper) < TEXT_ON_PAPER_MIN) {
    return ink;
  }
  return candidate;
}

export function pickMarkerText(
  fill: string,
  ink: string,
  paper: string,
): string {
  return absLc(ink, fill) >= absLc(paper, fill) ? ink : paper;
}

function markerMaxLc(bg: string, ink: string, paper: string): number {
  return Math.max(absLc(ink, bg), absLc(paper, bg));
}

function mixUntilMarkerPair(
  fill: string,
  toward: string,
  ink: string,
  paper: string,
): { markerFill: string; markerText: string } | null {
  let candidate = fill;
  for (
    let step = 0;
    step < MARKER_MIX_STEPS &&
    markerMaxLc(candidate, ink, paper) < MARKER_PAIR_MIN;
    step++
  ) {
    candidate = mixToward(candidate, toward, MIX_STEP);
  }
  if (markerMaxLc(candidate, ink, paper) < MARKER_PAIR_MIN) {
    return null;
  }
  return {
    markerFill: candidate,
    markerText: pickMarkerText(candidate, ink, paper),
  };
}

function rgbDist(a: string, b: string): number {
  const [ar, ag, ab] = parseRgb(a);
  const [br, bg, bb] = parseRgb(b);
  return (ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2;
}

export function ensureMarkerPair(
  fill: string,
  ink: string,
  paper: string,
): { markerFill: string; markerText: string } {
  if (markerMaxLc(fill, ink, paper) >= MARKER_PAIR_MIN) {
    return { markerFill: fill, markerText: pickMarkerText(fill, ink, paper) };
  }

  const towardInk = mixUntilMarkerPair(fill, ink, ink, paper);
  const towardPaper = mixUntilMarkerPair(fill, paper, ink, paper);

  if (towardInk && towardPaper) {
    return rgbDist(towardInk.markerFill, fill) <=
      rgbDist(towardPaper.markerFill, fill)
      ? towardInk
      : towardPaper;
  }
  if (towardInk) {
    return towardInk;
  }
  if (towardPaper) {
    return towardPaper;
  }

  return { markerFill: fill, markerText: pickMarkerText(fill, ink, paper) };
}

export function buildTypeColors(
  fill: string,
  ink: string,
  paper: string,
): {
  fill: string;
  textOnPaper: string;
  markerFill: string;
  markerText: string;
} {
  const { markerFill, markerText } = ensureMarkerPair(fill, ink, paper);
  return {
    fill,
    textOnPaper: ensureTextOnPaper(fill, paper, ink),
    markerFill,
    markerText,
  };
}
