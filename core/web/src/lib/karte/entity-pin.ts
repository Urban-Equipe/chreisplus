import type { EntityTypeKey } from "../theme/types";

/** On-screen size of a single entity pin. Clusters stay circles. */
export const ENTITY_PIN_CSS_PX = 36;
export const ENTITY_PIN_PIXEL_RATIO = 2;

export function entityPinImageId(type: EntityTypeKey): string {
  return `entity-pin-${type}`;
}

export function categoryPinImageId(key: string): string {
  return `category-pin-${key}`;
}

export function circlePinImageId(type: EntityTypeKey): string {
  return `circle-pin-${type}`;
}

const ENTITY_TYPES = ["aktivitaet", "ressource", "treffpunkt"] as const;

/** One type on the map, or null when the view mixes types or has no pins. */
export function soleEntityType(
  features: readonly { properties?: { entitaet?: unknown } | null }[],
): EntityTypeKey | null {
  let found: EntityTypeKey | null = null;
  for (const feature of features) {
    const entitaet = feature.properties?.entitaet;
    if (
      entitaet !== "aktivitaet" &&
      entitaet !== "ressource" &&
      entitaet !== "treffpunkt"
    ) {
      continue;
    }
    if (found === null) found = entitaet;
    else if (found !== entitaet) return null;
  }
  return found;
}

const CATEGORY_KEY = /^[a-z0-9][a-z0-9_-]*$/i;

/**
 * Category icon for a pin. `loaded` is the set of category keys whose images
 * were added. Missing category falls back to the type mark or the circle.
 */
export function pinImageIdFor(
  kategorie: unknown,
  loaded: ReadonlySet<string>,
  fallbackId: string | null,
): string | null {
  if (typeof kategorie === "string" && loaded.has(kategorie)) {
    return categoryPinImageId(kategorie);
  }
  return fallbackId;
}

/** The layer that should stay above this one when it is replaced in place. */
export function layerAboveId(
  layerIds: readonly string[],
  layerId: string,
): string | undefined {
  const index = layerIds.indexOf(layerId);
  if (index < 0 || index === layerIds.length - 1) return undefined;
  return layerIds[index + 1];
}

export function cssColorToHex(color: string): string | null {
  const trimmed = color.trim();
  const hex = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (hex?.[1]) return `#${hex[1]}`;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(trimmed);
  if (!rgb?.[1] || !rgb[2] || !rgb[3]) return null;
  const parts = [rgb[1], rgb[2], rgb[3]].map((part) =>
    Number(part).toString(16).padStart(2, "0"),
  );
  return `#${parts.join("")}`;
}

/** Paint every path in the marker colour. The source files are unfilled silhouettes. */
export function recolorEntitySvg(svg: string, fill: string): string {
  const hex = cssColorToHex(fill);
  if (hex === null) {
    throw new Error(`unsupported pin fill: ${fill}`);
  }
  const px = ENTITY_PIN_CSS_PX * ENTITY_PIN_PIXEL_RATIO;
  return svg
    .replace(/\swidth="[^"]*"/, ` width="${px}"`)
    .replace(/\sheight="[^"]*"/, ` height="${px}"`)
    .replace(/\sfill="[^"]*"/g, "")
    .replace(/<path\b/g, `<path fill="${hex}"`);
}

export function entityPinSymbolLayer(
  type: EntityTypeKey,
  source: string,
  offset: [number, number],
  clustered: boolean,
  iconImage: string | ["get", "pin"] = entityPinImageId(type),
): {
  id: string;
  type: "symbol";
  source: string;
  filter?: ["!", ["has", string]];
  layout: {
    "icon-image": string | ["get", "pin"];
    "icon-size": number;
    "icon-anchor": "center";
    "icon-allow-overlap": true;
    "icon-ignore-placement": true;
  };
  paint: {
    "icon-translate": [number, number];
    "icon-translate-anchor": "viewport";
  };
} {
  return {
    id: `unclustered-${type}`,
    type: "symbol",
    source,
    ...(clustered ? { filter: ["!", ["has", "point_count"]] as const } : {}),
    layout: {
      "icon-image": iconImage,
      "icon-size": 1,
      "icon-anchor": "center",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: {
      "icon-translate": offset,
      "icon-translate-anchor": "viewport",
    },
  };
}

export function parseEntityIconUrls(
  raw: string | undefined,
): Partial<Record<EntityTypeKey, string>> {
  if (raw === undefined || raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const out: Partial<Record<EntityTypeKey, string>> = {};
  for (const type of ENTITY_TYPES) {
    const value = (parsed as Record<string, unknown>)[type];
    if (typeof value === "string" && value.startsWith("/")) {
      out[type] = value;
    }
  }
  return out;
}

/** Category marks only. Entity-type silhouettes stay on the mixed map. */
export function parseCategoryIconUrls(
  raw: string | undefined,
): Record<string, string> {
  if (raw === undefined || raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if ((ENTITY_TYPES as readonly string[]).includes(key)) continue;
    if (!CATEGORY_KEY.test(key)) continue;
    if (typeof value === "string" && value.startsWith("/")) out[key] = value;
  }
  return out;
}
