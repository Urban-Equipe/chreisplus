import { APCAcontrast, sRGBtoY } from "apca-w3";

import { buildTypeColors, parseRgb } from "./hex";
import {
  ENTITY_TYPE_KEYS,
  type EntityTypeKey,
  SEASON_KEYS,
  type SeasonKey,
  type ThemeNeutrals,
  type ThemeTypeColors,
} from "./types";

const INK_PAPER_MIN = 75;
const MARKER_PAIR_MIN = 60;
const TEXT_ON_PAPER_MIN = 45;

export function absLc(textHex: string, bgHex: string): number {
  const textY = sRGBtoY(parseRgb(textHex));
  const bgY = sRGBtoY(parseRgb(bgHex));
  const lc = APCAcontrast(textY, bgY);
  return Math.abs(Number(lc));
}

export type SeasonPairsInput = {
  neutrals: ThemeNeutrals;
  types: Record<EntityTypeKey, ThemeTypeColors>;
};

function assertPair(name: string, lc: number, min: number): void {
  if (lc < min) {
    throw new Error(`APCA pair "${name}" failed: Lc=${lc.toFixed(1)} < ${min}`);
  }
}

export function assertSeasonPairs(input: SeasonPairsInput): void {
  const { ink, paper } = input.neutrals;
  assertPair("ink/paper", absLc(ink, paper), INK_PAPER_MIN);

  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { markerFill, markerText, textOnPaper } = input.types[typeKey];
    assertPair(
      `${typeKey} markerText/markerFill`,
      absLc(markerText, markerFill),
      MARKER_PAIR_MIN,
    );
    assertPair(
      `${typeKey} textOnPaper/paper`,
      absLc(textOnPaper, paper),
      TEXT_ON_PAPER_MIN,
    );
  }
}

export type ThemeFileLike = {
  neutrals: ThemeNeutrals;
  seasons: Record<SeasonKey, { types: Record<EntityTypeKey, string> }>;
};

export function assertAllSeasonsApca(theme: ThemeFileLike): void {
  const { ink, paper } = theme.neutrals;
  for (const season of SEASON_KEYS) {
    const seasonData = theme.seasons[season];
    const types = {} as Record<EntityTypeKey, ThemeTypeColors>;
    for (const typeKey of ENTITY_TYPE_KEYS) {
      const fill = seasonData.types[typeKey];
      types[typeKey] = buildTypeColors(fill, ink, paper);
    }
    assertSeasonPairs({ neutrals: theme.neutrals, types });
  }
}
