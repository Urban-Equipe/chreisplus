import { absLc, contrastRatio } from "./contrast";
import {
  buildTypeColors,
  FOCUS_MIN_RATIO,
  MARKER_PAIR_MIN_LC,
  TEXT_MIN_RATIO,
  TEXT_ON_PAPER_MIN_LC,
} from "./hex";
import {
  ENTITY_TYPE_KEYS,
  type EntityTypeKey,
  SEASON_KEYS,
  type SeasonKey,
  type ThemeNeutrals,
  type ThemeTypeColors,
} from "./types";

const INK_PAPER_MIN = 75;

export type SeasonPairsInput = {
  neutrals: ThemeNeutrals;
  types: Record<EntityTypeKey, ThemeTypeColors>;
};

function assertPair(name: string, lc: number, min: number): void {
  if (lc < min) {
    throw new Error(`APCA pair "${name}" failed: Lc=${lc.toFixed(1)} < ${min}`);
  }
}

function assertRatio(name: string, ratio: number, min: number): void {
  if (ratio < min) {
    throw new Error(
      `WCAG contrast "${name}" failed: ${ratio.toFixed(2)}:1 < ${min}:1`,
    );
  }
}

export function assertSeasonPairs(input: SeasonPairsInput): void {
  const { ink, paper } = input.neutrals;
  assertPair("ink/paper", absLc(ink, paper), INK_PAPER_MIN);

  // themeToCssVars emits this one token as --focus-color for every surface.
  assertRatio(
    "aktivitaet focus outline/paper",
    contrastRatio(input.types.aktivitaet.textOnPaper, paper),
    FOCUS_MIN_RATIO,
  );

  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { fill, markerFill, markerText, textOnPaper } = input.types[typeKey];

    // Rendered by .marker-link: fill --marker-bg, color --marker-text, brush mask.
    assertPair(
      `${typeKey} markerText/markerFill`,
      absLc(markerText, markerFill),
      MARKER_PAIR_MIN_LC,
    );
    assertRatio(
      `${typeKey} markerText/markerFill`,
      contrastRatio(markerText, markerFill),
      TEXT_MIN_RATIO,
    );

    // Tint-card icon chips: 2px ring uses --marker-text against the raw type fill.
    assertRatio(
      `${typeKey} chip boundary/markerText-fill`,
      contrastRatio(markerText, fill),
      FOCUS_MIN_RATIO,
    );

    // Rendered by detail heroes and readable type text tokens.
    assertPair(
      `${typeKey} textOnPaper/paper`,
      absLc(textOnPaper, paper),
      TEXT_ON_PAPER_MIN_LC,
    );
    assertRatio(
      `${typeKey} textOnPaper/paper`,
      contrastRatio(textOnPaper, paper),
      TEXT_MIN_RATIO,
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
