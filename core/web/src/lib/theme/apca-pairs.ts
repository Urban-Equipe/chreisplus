import { absLc, contrastRatio } from "./contrast";
import {
  buildTypeColors,
  FOCUS_MIN_RATIO,
  TEXT_MIN_RATIO,
  TEXT_ON_PAPER_MIN_LC,
} from "./hex";
import {
  ENTITY_TYPE_KEYS,
  type EntityTypeKey,
  type ThemeNeutrals,
  type ThemeTypeColors,
} from "./types";

const INK_PAPER_MIN = 75;

export type PalettePairsInput = {
  neutrals: ThemeNeutrals;
  primary: string;
  primaryLight: string;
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

function assertInkOn(name: string, fill: string, ink: string): void {
  assertPair(`${name} ink/fill`, absLc(ink, fill), TEXT_ON_PAPER_MIN_LC);
  assertRatio(`${name} ink/fill`, contrastRatio(ink, fill), TEXT_MIN_RATIO);
}

/** Ink on every brand fill, and ink on paper for the focus ring. */
export function assertPalettePairs(input: PalettePairsInput): void {
  const { ink, paper } = input.neutrals;
  assertPair("ink/paper", absLc(ink, paper), INK_PAPER_MIN);
  assertRatio(
    "focus outline/paper",
    contrastRatio(ink, paper),
    FOCUS_MIN_RATIO,
  );
  assertInkOn("primary", input.primary, ink);
  assertInkOn("primary-light", input.primaryLight, ink);
  for (const typeKey of ENTITY_TYPE_KEYS) {
    assertInkOn(typeKey, input.types[typeKey].fill, ink);
  }
}

export type ThemeFileLike = {
  neutrals: ThemeNeutrals;
  primary: string;
  primary_light: string;
  standards: Record<EntityTypeKey, string>;
};

export function assertThemeApca(theme: ThemeFileLike): void {
  const { ink } = theme.neutrals;
  const types = {} as Record<EntityTypeKey, ThemeTypeColors>;
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(theme.standards[typeKey], ink);
  }
  assertPalettePairs({
    neutrals: theme.neutrals,
    primary: theme.primary,
    primaryLight: theme.primary_light,
    types,
  });
}
