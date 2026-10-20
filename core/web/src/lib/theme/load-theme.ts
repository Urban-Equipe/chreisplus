import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

import { buildSeasonColor, buildTypeColors, isHexColor } from "./hex";
import { loadSaisonSnapshot } from "./saison-snapshot";
import {
  DEFAULT_LOGO_ACCENT,
  ENTITY_TYPE_KEYS,
  type EntityTypeKey,
  MONOCHROME_FALLBACK,
  SEASON_KEYS,
  type SeasonKey,
  type SeasonPalette,
  type ThemeAssets,
  type ThemeFile,
  type ThemeSnapshot,
} from "./types";

const themeCache = new Map<string, ThemeSnapshot>();

/** Clears module-level theme cache (tests only). */
export function resetThemeCache(): void {
  themeCache.clear();
}

export function loadTheme(instanceDir: string): ThemeSnapshot {
  const key = resolve(instanceDir);
  const cached = themeCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = loadThemeUncached(key);
  themeCache.set(key, loaded);
  return loaded;
}

function loadThemeUncached(instanceDir: string): ThemeSnapshot {
  const path = join(instanceDir, "theme.yml");
  if (!existsSync(path)) {
    return fallbackSnapshot(instanceDir);
  }
  let raw: unknown;
  try {
    raw = parse(readFileSync(path, "utf8"));
  } catch {
    return fallbackSnapshot(instanceDir);
  }
  const theme = validateThemeFile(raw);
  if (theme === null) {
    return fallbackSnapshot(instanceDir);
  }
  return buildSnapshot(instanceDir, theme);
}

function fallbackSnapshot(instanceDir: string): ThemeSnapshot {
  const { ink, paper } = MONOCHROME_FALLBACK.neutrals;
  const types = {} as ThemeSnapshot["types"];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(
      MONOCHROME_FALLBACK.types[typeKey].fill,
      ink,
      paper,
    );
  }
  const { assets, brand } = MONOCHROME_FALLBACK;
  const season = MONOCHROME_FALLBACK.season.map((color) =>
    buildSeasonColor(color.fill, ink, paper),
  ) as unknown as SeasonPalette;
  return {
    source: MONOCHROME_FALLBACK.source,
    activeSeason: MONOCHROME_FALLBACK.activeSeason,
    brand: { ...brand },
    neutrals: { ...MONOCHROME_FALLBACK.neutrals },
    types,
    season,
    assets: {
      logo: assets.logo,
      logoWordmark: assets.logoWordmark,
      logoAccentMask: assets.logoAccentMask,
      fonts: { ...assets.fonts },
      icons: { ...assets.icons },
      fallbacks: { ...assets.fallbacks },
      illustrations: copyIllustrations(assets.illustrations),
    },
    instanceDir,
  };
}

function validateThemeFile(raw: unknown): ThemeFile | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const doc = raw as Record<string, unknown>;

  const activeSeason = doc.active_season;
  if (typeof activeSeason !== "string" || !isSeasonKey(activeSeason)) {
    return null;
  }

  const neutrals = parseNeutrals(doc.neutrals);
  if (neutrals === null) {
    return null;
  }

  const standards = parseStandards(doc.standards);
  if (standards === null) {
    return null;
  }

  const seasons = parseSeasons(doc.seasons);
  if (seasons === null) {
    return null;
  }

  const brand = parseBrand(doc.brand);
  if (brand === null) {
    return null;
  }

  return {
    active_season: activeSeason,
    brand,
    neutrals,
    standards,
    seasons,
    assets: parseAssets(doc.assets),
  };
}

function parseStandards(raw: unknown): ThemeFile["standards"] | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const doc = raw as Record<string, unknown>;
  const standards = {} as Record<EntityTypeKey, string>;
  for (const typeKey of ENTITY_TYPE_KEYS) {
    const hex = doc[typeKey];
    if (!isHexColor(hex)) {
      return null;
    }
    standards[typeKey] = hex;
  }
  return standards;
}

function parsePalette(
  raw: unknown,
): readonly [string, string, string] | null {
  if (!Array.isArray(raw) || raw.length !== 3 || !raw.every(isHexColor)) {
    return null;
  }
  return [raw[0], raw[1], raw[2]];
}

function parseBrand(raw: unknown): ThemeFile["brand"] | null {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const doc = raw as Record<string, unknown>;
  const logoAccent = doc.logo_accent;
  if (logoAccent === undefined) {
    return {};
  }
  if (!isHexColor(logoAccent)) {
    return null;
  }
  return { logo_accent: logoAccent };
}

function isSeasonKey(v: string): v is SeasonKey {
  return (SEASON_KEYS as readonly string[]).includes(v);
}

function parseNeutrals(raw: unknown): ThemeFile["neutrals"] | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const n = raw as Record<string, unknown>;
  if (!isHexColor(n.ink) || !isHexColor(n.paper) || !isHexColor(n.muted)) {
    return null;
  }
  return { ink: n.ink, paper: n.paper, muted: n.muted };
}

function parseSeasons(raw: unknown): ThemeFile["seasons"] | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const doc = raw as Record<string, unknown>;
  const out = {} as ThemeFile["seasons"];

  for (const season of SEASON_KEYS) {
    const entry = doc[season];
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      return null;
    }
    const palette = parsePalette((entry as { palette?: unknown }).palette);
    if (palette === null) {
      return null;
    }
    out[season] = { palette };
  }

  return out;
}

function parseAssets(raw: unknown): ThemeFile["assets"] {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const doc = raw as Record<string, unknown>;
  const fontsRaw = doc.fonts;
  let fonts: { regular?: string; black?: string } | undefined;
  if (
    fontsRaw !== null &&
    typeof fontsRaw === "object" &&
    !Array.isArray(fontsRaw)
  ) {
    const f = fontsRaw as Record<string, unknown>;
    fonts = {
      regular: typeof f.regular === "string" ? f.regular : undefined,
      black: typeof f.black === "string" ? f.black : undefined,
    };
  }
  return {
    logo: typeof doc.logo === "string" ? doc.logo : undefined,
    logo_wordmark:
      typeof doc.logo_wordmark === "string" ? doc.logo_wordmark : undefined,
    logo_accent_mask:
      typeof doc.logo_accent_mask === "string"
        ? doc.logo_accent_mask
        : undefined,
    fonts,
    icons: parseStringRecord(doc.icons),
    fallbacks: parseStringRecord(doc.fallbacks),
    illustrations: parseIllustrationRecord(doc.illustrations),
  };
}

function copyIllustrations(
  illustrations: Readonly<Record<string, readonly string[]>>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, paths] of Object.entries(illustrations)) {
    out[key] = [...paths];
  }
  return out;
}

function parseIllustrationRecord(
  raw: unknown,
): Record<string, readonly string[]> | undefined {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string" && value.length > 0) {
      out[key] = [value];
      continue;
    }
    if (!Array.isArray(value)) {
      continue;
    }
    const paths = value.filter(
      (item): item is string => typeof item === "string" && item.length > 0,
    );
    if (paths.length > 0) {
      out[key] = paths;
    }
  }
  return out;
}

function parseStringRecord(raw: unknown): Record<string, string> | undefined {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") {
      out[key] = value;
    }
  }
  return out;
}

function buildSnapshot(instanceDir: string, theme: ThemeFile): ThemeSnapshot {
  const { ink, paper } = theme.neutrals;
  const activeSeason = loadSaisonSnapshot(instanceDir) ?? theme.active_season;
  const types = {} as ThemeSnapshot["types"];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(theme.standards[typeKey], ink, paper);
  }
  const season = theme.seasons[activeSeason].palette.map((fill) =>
    buildSeasonColor(fill, ink, paper),
  ) as unknown as SeasonPalette;
  return {
    source: "instance",
    activeSeason,
    brand: {
      logoAccent: theme.brand?.logo_accent ?? DEFAULT_LOGO_ACCENT,
    },
    neutrals: theme.neutrals,
    types,
    season,
    assets: normalizeAssets(theme.assets),
    instanceDir,
  };
}

function normalizeAssets(raw: ThemeFile["assets"]): ThemeAssets {
  return {
    logo: raw?.logo ?? null,
    logoWordmark: raw?.logo_wordmark ?? null,
    logoAccentMask: raw?.logo_accent_mask ?? null,
    fonts: {
      regular: raw?.fonts?.regular ?? null,
      black: raw?.fonts?.black ?? null,
    },
    icons: raw?.icons ?? {},
    fallbacks: raw?.fallbacks ?? {},
    illustrations: copyIllustrations(raw?.illustrations ?? {}),
  };
}
