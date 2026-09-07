export type SeasonKey = "fruehling" | "sommer" | "herbst" | "winter";

export type EntityTypeKey = "aktivitaet" | "ressource" | "treffpunkt";

export const SEASON_KEYS: readonly SeasonKey[] = [
  "fruehling",
  "sommer",
  "herbst",
  "winter",
];

export const ENTITY_TYPE_KEYS: readonly EntityTypeKey[] = [
  "aktivitaet",
  "ressource",
  "treffpunkt",
];

export type ThemeNeutrals = {
  ink: string;
  paper: string;
  muted: string;
};

export type ThemeTypeColors = {
  fill: string;
  textOnPaper: string;
  markerFill: string;
  markerText: string;
};

export type ThemeAssets = {
  logo: string | null;
  fonts: { regular: string | null; black: string | null };
  icons: Record<string, string>;
  fallbacks: Record<string, string>;
};

export type ThemeSnapshot = {
  source: "instance" | "fallback";
  activeSeason: SeasonKey;
  neutrals: ThemeNeutrals;
  types: Record<EntityTypeKey, ThemeTypeColors>;
  assets: ThemeAssets;
  instanceDir: string;
};

export type ThemeFile = {
  active_season: SeasonKey;
  neutrals: ThemeNeutrals;
  seasons: Record<SeasonKey, { types: Record<EntityTypeKey, string> }>;
  assets?: {
    logo?: string;
    fonts?: { regular?: string; black?: string };
    icons?: Record<string, string>;
    fallbacks?: Record<string, string>;
  };
};

const INK = "#231F20";
const PAPER = "#FFFFFF";

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }
  return Object.freeze(value);
}

/**
 * Deep-frozen so every fallback snapshot must copy nested objects instead of
 * sharing (and mutating) this template.
 */
export const MONOCHROME_FALLBACK: Omit<ThemeSnapshot, "instanceDir"> =
  deepFreeze({
    source: "fallback",
    activeSeason: "herbst",
    neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
    types: {
      aktivitaet: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
      },
      ressource: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
      },
      treffpunkt: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
      },
    },
    assets: {
      logo: null,
      fonts: { regular: null, black: null },
      icons: {},
      fallbacks: {},
    },
  });
