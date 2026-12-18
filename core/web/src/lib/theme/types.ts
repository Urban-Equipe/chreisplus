export type EntityTypeKey = "aktivitaet" | "ressource" | "treffpunkt";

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
  onFill: string;
};

export type ThemeAssets = {
  logo: string | null;
  logoPaper: string | null;
  /** Default image for shared links and search previews (1200×630 PNG). */
  shareBild: string | null;
  fonts: { regular: string | null; black: string | null };
  icons: Readonly<Record<string, string>>;
  fallbacks: Readonly<Record<string, string>>;
  illustrations: Readonly<Record<string, readonly string[]>>;
};

export type ThemeSnapshot = {
  source: "instance" | "fallback";
  neutrals: ThemeNeutrals;
  primary: string;
  primaryLight: string;
  types: Record<EntityTypeKey, ThemeTypeColors>;
  assets: ThemeAssets;
  instanceDir: string;
};

export type ThemeFile = {
  neutrals: ThemeNeutrals;
  primary: string;
  primary_light: string;
  standards: Record<EntityTypeKey, string>;
  assets?: {
    logo?: string;
    logo_paper?: string;
    share_bild?: string;
    fonts?: { regular?: string; black?: string };
    icons?: Record<string, string>;
    fallbacks?: Record<string, string>;
    illustrations?: Record<string, readonly string[]>;
  };
};

const INK = "#000000";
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
 * sharing (and mutating) this template. No brand fills: content on the ink
 * ground is paper.
 */
export const MONOCHROME_FALLBACK: Omit<ThemeSnapshot, "instanceDir"> =
  deepFreeze({
    source: "fallback",
    neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
    primary: INK,
    primaryLight: PAPER,
    types: {
      aktivitaet: { fill: INK, onFill: PAPER },
      ressource: { fill: INK, onFill: PAPER },
      treffpunkt: { fill: INK, onFill: PAPER },
    },
    assets: {
      logo: null,
      logoPaper: null,
      shareBild: null,
      fonts: { regular: null, black: null },
      icons: {},
      fallbacks: {},
      illustrations: {},
    },
  });
