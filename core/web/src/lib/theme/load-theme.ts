import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

import { buildTypeColors, isHexColor } from "./hex";
import {
  ENTITY_TYPE_KEYS,
  type EntityTypeKey,
  MONOCHROME_FALLBACK,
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
  const { assets } = MONOCHROME_FALLBACK;
  return {
    source: MONOCHROME_FALLBACK.source,
    neutrals: { ...MONOCHROME_FALLBACK.neutrals },
    primary: MONOCHROME_FALLBACK.primary,
    primaryLight: MONOCHROME_FALLBACK.primaryLight,
    types: {
      aktivitaet: { ...MONOCHROME_FALLBACK.types.aktivitaet },
      ressource: { ...MONOCHROME_FALLBACK.types.ressource },
      treffpunkt: { ...MONOCHROME_FALLBACK.types.treffpunkt },
    },
    assets: {
      logo: assets.logo,
      logoPaper: assets.logoPaper,
      shareBild: assets.shareBild,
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
  const neutrals = parseNeutrals(doc.neutrals);
  if (neutrals === null) {
    return null;
  }
  if (!isHexColor(doc.primary) || !isHexColor(doc.primary_light)) {
    return null;
  }
  const standards = parseStandards(doc.standards);
  if (standards === null) {
    return null;
  }
  return {
    neutrals,
    primary: doc.primary,
    primary_light: doc.primary_light,
    standards,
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
    logo_paper: typeof doc.logo_paper === "string" ? doc.logo_paper : undefined,
    share_bild: typeof doc.share_bild === "string" ? doc.share_bild : undefined,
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
  const { ink } = theme.neutrals;
  const types = {} as ThemeSnapshot["types"];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(theme.standards[typeKey], ink);
  }
  return {
    source: "instance",
    neutrals: theme.neutrals,
    primary: theme.primary,
    primaryLight: theme.primary_light,
    types,
    assets: normalizeAssets(theme.assets),
    instanceDir,
  };
}

function normalizeAssets(raw: ThemeFile["assets"]): ThemeAssets {
  return {
    logo: raw?.logo ?? null,
    logoPaper: raw?.logo_paper ?? null,
    shareBild: raw?.share_bild ?? null,
    fonts: {
      regular: raw?.fonts?.regular ?? null,
      black: raw?.fonts?.black ?? null,
    },
    icons: raw?.icons ?? {},
    fallbacks: raw?.fallbacks ?? {},
    illustrations: copyIllustrations(raw?.illustrations ?? {}),
  };
}
