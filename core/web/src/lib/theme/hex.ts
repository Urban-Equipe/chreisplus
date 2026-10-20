import { absLc, contrastRatio, mixToward, parseRgb } from "./contrast";

const HEX = /^#([0-9A-Fa-f]{6})$/;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

export const TEXT_ON_PAPER_MIN_LC = 45;
export const TEXT_MIN_RATIO = 4.5;
export const MARKER_PAIR_MIN_LC = 60;
export const FOCUS_MIN_RATIO = 3;

const TEXT_MIX_STEPS = 24;
const MARKER_MIX_STEPS = 40;
const MIX_STEP = 0.08;

/** Body/badge text on paper: APCA readability plus WCAG 1.4.3 ratio. */
function textOnPaperOk(candidate: string, paper: string): boolean {
  return (
    absLc(candidate, paper) >= TEXT_ON_PAPER_MIN_LC &&
    contrastRatio(candidate, paper) >= TEXT_MIN_RATIO
  );
}

export function ensureTextOnPaper(
  fill: string,
  paper: string,
  ink: string,
): string {
  let candidate = fill;
  for (
    let step = 0;
    step < TEXT_MIX_STEPS && !textOnPaperOk(candidate, paper);
    step++
  ) {
    candidate = mixToward(candidate, ink, MIX_STEP);
  }
  if (!textOnPaperOk(candidate, paper)) {
    return ink;
  }
  return candidate;
}

/** Marker text on marker fill: APCA plus WCAG 1.4.3 ratio. */
function markerPairOk(text: string, bg: string): boolean {
  return (
    absLc(text, bg) >= MARKER_PAIR_MIN_LC &&
    contrastRatio(text, bg) >= TEXT_MIN_RATIO
  );
}

export function pickMarkerText(
  fill: string,
  ink: string,
  paper: string,
): string {
  const inkOk = markerPairOk(ink, fill);
  const paperOk = markerPairOk(paper, fill);
  if (inkOk !== paperOk) {
    return inkOk ? ink : paper;
  }
  return absLc(ink, fill) >= absLc(paper, fill) ? ink : paper;
}

/** Non-text on a type fill: ink when it clears 3:1, otherwise paper. */
export function uiOnFill(fill: string, ink: string, paper: string): string {
  return contrastRatio(ink, fill) >= FOCUS_MIN_RATIO ? ink : paper;
}

function markerFillOk(bg: string, ink: string, paper: string): boolean {
  return markerPairOk(ink, bg) || markerPairOk(paper, bg);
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
    step < MARKER_MIX_STEPS && !markerFillOk(candidate, ink, paper);
    step++
  ) {
    candidate = mixToward(candidate, toward, MIX_STEP);
  }
  if (!markerFillOk(candidate, ink, paper)) {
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
  if (markerFillOk(fill, ink, paper)) {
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

function textForFill(
  fill: string,
  ink: string,
  paper: string,
): string | null {
  const inkOk = contrastRatio(ink, fill) >= TEXT_MIN_RATIO;
  const paperOk = contrastRatio(paper, fill) >= TEXT_MIN_RATIO;
  if (inkOk && paperOk) {
    return absLc(ink, fill) >= absLc(paper, fill) ? ink : paper;
  }
  if (inkOk) return ink;
  if (paperOk) return paper;
  return null;
}

/** Mid swatches move toward ink or paper until body text clears 4.5:1. */
function ensureReadableFill(
  fill: string,
  ink: string,
  paper: string,
): { fill: string; onFill: string } {
  const direct = textForFill(fill, ink, paper);
  if (direct !== null) {
    return { fill, onFill: direct };
  }
  let towardInk: { fill: string; onFill: string } | null = null;
  let towardPaper: { fill: string; onFill: string } | null = null;
  let inkCandidate = fill;
  let paperCandidate = fill;
  for (let step = 0; step < MARKER_MIX_STEPS; step++) {
    if (!towardInk) {
      inkCandidate = mixToward(inkCandidate, ink, MIX_STEP);
      const inkText = textForFill(inkCandidate, ink, paper);
      if (inkText !== null) {
        towardInk = { fill: inkCandidate, onFill: inkText };
      }
    }
    if (!towardPaper) {
      paperCandidate = mixToward(paperCandidate, paper, MIX_STEP);
      const paperText = textForFill(paperCandidate, ink, paper);
      if (paperText !== null) {
        towardPaper = { fill: paperCandidate, onFill: paperText };
      }
    }
  }
  if (towardInk && towardPaper) {
    return rgbDist(towardInk.fill, fill) <= rgbDist(towardPaper.fill, fill)
      ? towardInk
      : towardPaper;
  }
  return (
    towardInk ??
    towardPaper ?? { fill, onFill: pickMarkerText(fill, ink, paper) }
  );
}

export function buildSeasonColor(
  fill: string,
  ink: string,
  paper: string,
): { fill: string; onFill: string; textOnPaper: string } {
  const readable = ensureReadableFill(fill, ink, paper);
  return {
    fill: readable.fill,
    onFill: readable.onFill,
    textOnPaper: ensureTextOnPaper(fill, paper, ink),
  };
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
  onFill: string;
} {
  const { markerFill, markerText } = ensureMarkerPair(fill, ink, paper);
  return {
    fill,
    textOnPaper: ensureTextOnPaper(fill, paper, ink),
    markerFill,
    markerText,
    onFill: pickMarkerText(fill, ink, paper),
  };
}
