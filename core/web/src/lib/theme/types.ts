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
  onFill: string;
};

export type SeasonColor = {
  fill: string;
  onFill: string;
  textOnPaper: string;
};

export type SeasonPalette = readonly [SeasonColor, SeasonColor, SeasonColor];

export type ThemeBrand = {
  logoAccent: string;
};

export type ThemeAssets = {
  logo: string | null;
  logoWordmark: string | null;
  logoAccentMask: string | null;
  fonts: { regular: string | null; black: string | null };
  icons: Readonly<Record<string, string>>;
  fallbacks: Readonly<Record<string, string>>;
  illustrations: Readonly<Record<string, readonly string[]>>;
};

export type ThemeSnapshot = {
  source: "instance" | "fallback";
  activeSeason: SeasonKey;
  brand: ThemeBrand;
  neutrals: ThemeNeutrals;
  types: Record<EntityTypeKey, ThemeTypeColors>;
  season: SeasonPalette;
  assets: ThemeAssets;
  instanceDir: string;
};

export type ThemeFile = {
  active_season: SeasonKey;
  brand?: { logo_accent?: string };
  neutrals: ThemeNeutrals;
  standards: Record<EntityTypeKey, string>;
  seasons: Record<
    SeasonKey,
    { palette: readonly [string, string, string] }
  >;
  assets?: {
    logo?: string;
    logo_wordmark?: string;
    logo_accent_mask?: string;
    fonts?: { regular?: string; black?: string };
    icons?: Record<string, string>;
    fallbacks?: Record<string, string>;
    illustrations?: Record<string, readonly string[]>;
  };
};

const INK = "#231F20";
const PAPER = "#FFFFFF";
export const DEFAULT_LOGO_ACCENT = "#48BDE8";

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
    brand: { logoAccent: DEFAULT_LOGO_ACCENT },
    neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
    types: {
      aktivitaet: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
        onFill: PAPER,
      },
      ressource: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
        onFill: PAPER,
      },
      treffpunkt: {
        fill: INK,
        textOnPaper: INK,
        markerFill: INK,
        markerText: PAPER,
        onFill: PAPER,
      },
    },
    season: [
      { fill: INK, onFill: PAPER, textOnPaper: INK },
      { fill: INK, onFill: PAPER, textOnPaper: INK },
      { fill: INK, onFill: PAPER, textOnPaper: INK },
    ],
    assets: {
      logo: null,
      logoWordmark: null,
      logoAccentMask: null,
      fonts: { regular: null, black: null },
      icons: {},
      fallbacks: {},
      illustrations: {},
    },
  });
