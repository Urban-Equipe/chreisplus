import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

/** The `ressourcenart` enum of `core/schemas/ressource.json`, in default section order. */
export const RESSOURCENART_KEYS = [
  "raeume",
  "material",
  "finanzierung",
  "wissen",
  "unterstuetzung",
] as const;

export type RessourcenartKey = (typeof RESSOURCENART_KEYS)[number];

export type RessourcenartDef = {
  key: RessourcenartKey;
  titelDe: string;
  beschreibungDe: string;
};

const DEFAULTS: Record<RessourcenartKey, Omit<RessourcenartDef, "key">> = {
  raeume: {
    titelDe: "Räume mieten",
    beschreibungDe:
      "Säle, Küchen und Werkstätten im Quartier: für ein Fest, einen Kurs oder die nächste Vereinssitzung.",
  },
  material: {
    titelDe: "Material leihen",
    beschreibungDe:
      "Festbänke, Werkzeug, Spiele und Technik: ausleihen statt kaufen.",
  },
  finanzierung: {
    titelDe: "Finanzierung finden",
    beschreibungDe:
      "Beiträge und Fonds für Ideen, die das Quartier lebendiger machen.",
  },
  wissen: {
    titelDe: "Wissen erlangen",
    beschreibungDe:
      "Leitfäden, Beratung und Kurse, damit dein Vorhaben gelingt.",
  },
  unterstuetzung: {
    titelDe: "Unterstützung erhalten",
    beschreibungDe:
      "Nachbarschaftshilfen und Anlaufstellen, wenn du Hilfe brauchst oder Hilfe geben möchtest.",
  },
};

export function isRessourcenartKey(value: unknown): value is RessourcenartKey {
  return (
    typeof value === "string" &&
    (RESSOURCENART_KEYS as readonly string[]).includes(value)
  );
}

function defaultDef(key: RessourcenartKey): RessourcenartDef {
  return { key, ...DEFAULTS[key] };
}

function deText(value: unknown, field: string, key: string, path: string) {
  if (value === undefined) {
    return null;
  }
  const de =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as { de?: unknown }).de
      : undefined;
  if (typeof de !== "string" || de.trim().length === 0) {
    throw new Error(
      `ressourcenarten.yml entry '${key}' needs ${field}.de in ${path}`,
    );
  }
  return de.trim();
}

const cache = new Map<string, RessourcenartDef[]>();

/**
 * Section titles, descriptions and order for the Ressourcen page.
 * `ressourcenarten.yml` is optional; keys it leaves out follow in default order.
 */
export function loadRessourcenarten(instanceDir: string): RessourcenartDef[] {
  const dir = resolve(instanceDir);
  const cached = cache.get(dir);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = loadUncached(dir);
  cache.set(dir, loaded);
  return loaded;
}

function loadUncached(instanceDir: string): RessourcenartDef[] {
  const path = join(instanceDir, "ressourcenarten.yml");
  if (!existsSync(path)) {
    return RESSOURCENART_KEYS.map(defaultDef);
  }
  const raw = parse(readFileSync(path, "utf8"));
  if (raw === null || raw === undefined) {
    return RESSOURCENART_KEYS.map(defaultDef);
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`ressourcenarten.yml must be a mapping: ${path}`);
  }
  const out: RessourcenartDef[] = [];
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!isRessourcenartKey(key)) {
      throw new Error(
        `ressourcenarten.yml: unknown Ressourcenart '${key}' in ${path}`,
      );
    }
    if (entry !== null && (typeof entry !== "object" || Array.isArray(entry))) {
      throw new Error(
        `ressourcenarten.yml entry '${key}' must be an object in ${path}`,
      );
    }
    const fields = (entry ?? {}) as Record<string, unknown>;
    const fallback = DEFAULTS[key];
    out.push({
      key,
      titelDe: deText(fields.titel, "titel", key, path) ?? fallback.titelDe,
      beschreibungDe:
        deText(fields.beschreibung, "beschreibung", key, path) ??
        fallback.beschreibungDe,
    });
  }
  const seen = new Set(out.map((def) => def.key));
  for (const key of RESSOURCENART_KEYS) {
    if (!seen.has(key)) {
      out.push(defaultDef(key));
    }
  }
  return out;
}
