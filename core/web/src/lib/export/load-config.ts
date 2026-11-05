import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

import type { CameraBearing, CameraConfig } from "../karte/camera";
import { slugifyQuartier } from "./slug";

export type KategorieDef = { key: string; labelDe: string; satzDe: string };
export type QuartierDef = { name: string; slug: string; kreis: number | null };

export function kreisNumbers(quartiere: QuartierDef[]): number[] {
  const nums = [
    ...new Set(
      quartiere.map((q) => q.kreis).filter((n): n is number => n !== null),
    ),
  ];
  nums.sort((a, b) => a - b);
  return nums;
}
export type MapBounds = [[number, number], [number, number]];

const KEY_RE = /^[a-z0-9_-]+$/;

const kategorienCache = new Map<string, KategorieDef[]>();
const quartiereCache = new Map<string, QuartierDef[]>();

export function loadKategorien(instanceDir: string): KategorieDef[] {
  const key = resolve(instanceDir);
  const cached = kategorienCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = loadKategorienUncached(key);
  kategorienCache.set(key, loaded);
  return loaded;
}

function loadKategorienUncached(instanceDir: string): KategorieDef[] {
  const path = join(instanceDir, "kategorien.yml");
  if (!existsSync(path)) {
    throw new Error(`Missing kategorien.yml at ${path}`);
  }
  const raw = parse(readFileSync(path, "utf8"));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`kategorien.yml must be a mapping: ${path}`);
  }
  const out: KategorieDef[] = [];
  for (const key of Object.keys(raw as object).sort()) {
    if (!KEY_RE.test(key)) {
      throw new Error(
        `Category key '${key}' is not URL-safe [a-z0-9_-]+ in ${path}`,
      );
    }
    const entry = (raw as Record<string, unknown>)[key];
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(
        `kategorien.yml entry '${key}' must be an object in ${path}`,
      );
    }
    const label = (entry as { label?: unknown }).label;
    if (label === null || typeof label !== "object" || Array.isArray(label)) {
      throw new Error(
        `kategorien.yml entry '${key}' needs label.de in ${path}`,
      );
    }
    const de = (label as { de?: unknown }).de;
    if (typeof de !== "string" || de.length === 0) {
      throw new Error(
        `kategorien.yml entry '${key}' needs label.de in ${path}`,
      );
    }
    const satz = (entry as { satz?: unknown }).satz;
    if (satz === null || typeof satz !== "object" || Array.isArray(satz)) {
      throw new Error(`kategorien.yml entry '${key}' needs satz.de in ${path}`);
    }
    const satzDe = (satz as { de?: unknown }).de;
    if (typeof satzDe !== "string" || satzDe.length === 0) {
      throw new Error(`kategorien.yml entry '${key}' needs satz.de in ${path}`);
    }
    out.push({ key, labelDe: de, satzDe });
  }
  return out;
}

export function loadQuartiere(instanceDir: string): QuartierDef[] {
  const key = resolve(instanceDir);
  const cached = quartiereCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = loadQuartiereUncached(key);
  quartiereCache.set(key, loaded);
  return loaded;
}

function loadQuartiereUncached(instanceDir: string): QuartierDef[] {
  const { parsed, path } = readQuartiereGeojson(instanceDir);
  const seen = new Map<string, string>();
  const out: QuartierDef[] = [];
  for (const feature of parsed.features) {
    if (feature === null || typeof feature !== "object") {
      throw new Error(
        `quartiere.geojson feature missing properties.name in ${path}`,
      );
    }
    const props = (feature as { properties?: unknown }).properties;
    const name =
      props !== null && typeof props === "object" && !Array.isArray(props)
        ? (props as { name?: unknown }).name
        : undefined;
    if (typeof name !== "string" || name.length === 0) {
      throw new Error(
        `quartiere.geojson feature missing properties.name in ${path}`,
      );
    }
    const slug = slugifyQuartier(name);
    if (!slug) {
      throw new Error(
        `quartiere.geojson name '${name}' slugs empty in ${path}`,
      );
    }
    const prev = seen.get(slug);
    if (prev) {
      throw new Error(
        `quartier slug '${slug}' collides ('${prev}' and '${name}') in ${path}`,
      );
    }
    seen.set(slug, name);
    const rawKreis =
      props !== null && typeof props === "object" && !Array.isArray(props)
        ? (props as { kreis?: unknown }).kreis
        : undefined;
    let kreis: number | null = null;
    if (rawKreis !== undefined && rawKreis !== null) {
      if (
        typeof rawKreis !== "number" ||
        !Number.isInteger(rawKreis) ||
        rawKreis < 0
      ) {
        throw new Error(
          `quartiere.geojson feature '${name}' has invalid properties.kreis in ${path}`,
        );
      }
      kreis = rawKreis;
    }
    out.push({ name, slug, kreis });
  }
  out.sort((a, b) => a.slug.localeCompare(b.slug));
  return out;
}

function readQuartiereGeojson(instanceDir: string): {
  parsed: { features: unknown[] };
  path: string;
} {
  const path = join(instanceDir, "geo", "quartiere.geojson");
  if (!existsSync(path)) {
    throw new Error(`Missing geo/quartiere.geojson at ${path}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new Error(`Invalid JSON in ${path}`, { cause: err });
  }
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    (parsed as { type?: unknown }).type !== "FeatureCollection" ||
    !Array.isArray((parsed as { features?: unknown }).features)
  ) {
    throw new Error(`quartiere.geojson must be a FeatureCollection: ${path}`);
  }
  return { parsed: parsed as { features: unknown[] }, path };
}

export function loadQuartierBounds(
  instanceDir: string,
  kreis?: number,
): MapBounds | undefined {
  const { parsed } = readQuartiereGeojson(instanceDir);
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  function visit(value: unknown): void {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") {
      minLon = Math.min(minLon, value[0]);
      minLat = Math.min(minLat, value[1]);
      maxLon = Math.max(maxLon, value[0]);
      maxLat = Math.max(maxLat, value[1]);
      return;
    }
    for (const child of value) visit(child);
  }

  for (const feature of parsed.features) {
    if (feature === null || typeof feature !== "object") continue;
    if (kreis !== undefined) {
      const properties = (feature as { properties?: { kreis?: unknown } })
        .properties;
      if (properties?.kreis !== kreis) continue;
    }
    const geometry = (feature as { geometry?: unknown }).geometry;
    if (geometry === null || typeof geometry !== "object") continue;
    visit((geometry as { coordinates?: unknown }).coordinates);
  }
  return Number.isFinite(minLon)
    ? [
        [minLon, minLat],
        [maxLon, maxLat],
      ]
    : undefined;
}

/** Quartier polygons for one Kreis. The page embeds this; the map does not fetch it. */
export function loadQuartierFeatures(
  instanceDir: string,
  kreis: number,
): { type: "FeatureCollection"; features: unknown[] } {
  const { parsed } = readQuartiereGeojson(instanceDir);
  const features = parsed.features.filter((feature) => {
    if (feature === null || typeof feature !== "object") return false;
    const properties = (feature as { properties?: { kreis?: unknown } })
      .properties;
    return properties?.kreis === kreis;
  });
  return { type: "FeatureCollection", features };
}

/** Boundary of a filtered Kreis or Quartier. The city has none. */
export function loadAreaOutline(
  instanceDir: string,
  area: { kreis: number | null; quartier: string | null },
): { type: "FeatureCollection"; features: unknown[] } | null {
  if (area.quartier !== null && area.quartier !== "") {
    const { parsed } = readQuartiereGeojson(instanceDir);
    const features = parsed.features.filter((feature) => {
      if (feature === null || typeof feature !== "object") return false;
      const properties = (feature as { properties?: { name?: unknown } })
        .properties;
      const name = properties?.name;
      return (
        typeof name === "string" && slugifyQuartier(name) === area.quartier
      );
    });
    return features.length > 0 ? { type: "FeatureCollection", features } : null;
  }
  if (area.kreis !== null) {
    const collection = loadQuartierFeatures(instanceDir, area.kreis);
    return collection.features.length > 0 ? collection : null;
  }
  return null;
}

function parseKameraBearing(
  entry: unknown,
  label: string,
  path: string,
): CameraBearing {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`${label} must be an object in ${path}`);
  }
  const bearing = (entry as { bearing?: unknown }).bearing;
  if (
    bearing === null ||
    typeof bearing !== "object" ||
    Array.isArray(bearing)
  ) {
    throw new Error(
      `${label} needs bearing.breit and bearing.schmal in ${path}`,
    );
  }
  const breit = (bearing as { breit?: unknown }).breit;
  const schmal = (bearing as { schmal?: unknown }).schmal;
  if (typeof breit !== "number" || typeof schmal !== "number") {
    throw new Error(
      `${label} needs numeric bearing.breit and bearing.schmal in ${path}`,
    );
  }
  return { breit, schmal };
}

export function loadKamera(instanceDir: string): CameraConfig {
  const path = join(resolve(instanceDir), "geo", "kamera.yml");
  if (!existsSync(path)) {
    return { stadt: null, kreis: new Map() };
  }
  const raw = parse(readFileSync(path, "utf8"));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`kamera.yml must be a mapping: ${path}`);
  }
  const record = raw as Record<string, unknown>;
  let stadt: CameraBearing | null = null;
  if (record.stadt !== undefined && record.stadt !== null) {
    stadt = parseKameraBearing(record.stadt, "kamera.yml stadt", path);
  }
  const kreis = new Map<number, CameraBearing>();
  const kreisRaw = record.kreis;
  if (kreisRaw !== undefined && kreisRaw !== null) {
    if (typeof kreisRaw !== "object" || Array.isArray(kreisRaw)) {
      throw new Error(`kamera.yml kreis must be a mapping: ${path}`);
    }
    for (const key of Object.keys(kreisRaw as object)) {
      if (!/^(?:[1-9]\d*|0)$/.test(key) || key !== String(Number(key))) {
        throw new Error(
          `kamera.yml kreis key '${key}' must be an integer without a leading zero in ${path}`,
        );
      }
      const num = Number(key);
      kreis.set(
        num,
        parseKameraBearing(
          (kreisRaw as Record<string, unknown>)[key],
          `kamera.yml kreis.${key}`,
          path,
        ),
      );
    }
  }
  return { stadt, kreis };
}
