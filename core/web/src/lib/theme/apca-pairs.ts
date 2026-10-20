import { absLc, contrastRatio } from "./contrast";
import {
  buildSeasonColor,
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
  type SeasonPalette,
  type ThemeNeutrals,
  type ThemeTypeColors,
} from "./types";

const INK_PAPER_MIN = 75;

export type SeasonPairsInput = {
  neutrals: ThemeNeutrals;
  types: Record<EntityTypeKey, ThemeTypeColors>;
  season?: SeasonPalette;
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

  const focus =
    input.season?.[0].textOnPaper ?? input.types.aktivitaet.textOnPaper;
  assertRatio(
    input.season
      ? "season focus outline/paper"
      : "aktivitaet focus outline/paper",
    contrastRatio(focus, paper),
    FOCUS_MIN_RATIO,
  );

  input.season?.forEach((color, index) => {
    const name = `season-${index + 1}`;
    assertPair(
      `${name} onFill/fill`,
      absLc(color.onFill, color.fill),
      TEXT_ON_PAPER_MIN_LC,
    );
    assertRatio(
      `${name} onFill/fill`,
      contrastRatio(color.onFill, color.fill),
      TEXT_MIN_RATIO,
    );
    assertPair(
      `${name} textOnPaper/paper`,
      absLc(color.textOnPaper, paper),
      TEXT_ON_PAPER_MIN_LC,
    );
    assertRatio(
      `${name} textOnPaper/paper`,
      contrastRatio(color.textOnPaper, paper),
      TEXT_MIN_RATIO,
    );
  });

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
  standards: Record<EntityTypeKey, string>;
  seasons: Record<SeasonKey, { palette: readonly [string, string, string] }>;
};

export function assertAllSeasonsApca(theme: ThemeFileLike): void {
  const { ink, paper } = theme.neutrals;
  const types = {} as Record<EntityTypeKey, ThemeTypeColors>;
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(theme.standards[typeKey], ink, paper);
  }
  for (const season of SEASON_KEYS) {
    const palette = theme.seasons[season].palette;
    const colors = palette.map((fill) => buildSeasonColor(fill, ink, paper));
    assertSeasonPairs({
      neutrals: theme.neutrals,
      types,
      season: [colors[0], colors[1], colors[2]],
    });
  }
}
