import type { EntityTypeKey, ThemeTypeColors } from "../theme/types";
import { ENTITY_TYPE_KEYS } from "../theme/types";

function isEntityTypeKey(value: string): value is EntityTypeKey {
  return (ENTITY_TYPE_KEYS as readonly string[]).includes(value);
}

export function pinColorsForEntity(
  entitaet: string,
  types: Record<EntityTypeKey, ThemeTypeColors>,
): { pinColor: string; pinStrokeColor: string } {
  const key: EntityTypeKey = isEntityTypeKey(entitaet)
    ? entitaet
    : "treffpunkt";
  return {
    pinColor: types[key].markerFill,
    pinStrokeColor: types[key].markerText,
  };
}

const FALLBACK_INK = "#231F20";
const FALLBACK_PAPER = "#FFFFFF";

/**
 * Without theme tokens the pin falls back to ink on a paper stroke: the
 * monochrome fallback theme paints ink pins, so an ink stroke would be
 * invisible against them.
 */
export function resolveMapPinColors(
  pinColor?: string,
  pinStrokeColor?: string,
  cssTreffpunkt?: string,
  cssPinStroke?: string,
): { fill: string; stroke: string } {
  const fill = pinColor?.trim() || cssTreffpunkt?.trim() || FALLBACK_INK;
  const stroke =
    pinStrokeColor?.trim() || cssPinStroke?.trim() || FALLBACK_PAPER;
  return { fill, stroke };
}

function cssOr(
  read: (property: string) => string,
  property: string,
  fallback: string,
): string {
  const value = read(property).trim();
  return value.length > 0 ? value : fallback;
}

export function typeMarkerColors(
  read: (property: string) => string,
  fallbackFill: string,
  fallbackStroke: string,
): Record<EntityTypeKey, { fill: string; stroke: string }> {
  const fill = (type: EntityTypeKey) =>
    cssOr(read, `--color-type-${type}-marker`, fallbackFill);
  const stroke = (type: EntityTypeKey) =>
    cssOr(read, `--color-type-${type}-marker-text`, fallbackStroke);
  return {
    aktivitaet: { fill: fill("aktivitaet"), stroke: stroke("aktivitaet") },
    ressource: { fill: fill("ressource"), stroke: stroke("ressource") },
    treffpunkt: { fill: fill("treffpunkt"), stroke: stroke("treffpunkt") },
  };
}

/**
 * Unclustered pins take the marker colour of their entity type.
 */
export function unclusteredPinPaint(
  read: (property: string) => string,
  fallbackFill: string,
  fallbackStroke: string,
): {
  "circle-color": (string | string[])[];
  "circle-stroke-color": (string | string[])[];
} {
  const colors = typeMarkerColors(read, fallbackFill, fallbackStroke);
  return {
    "circle-color": [
      "match",
      ["get", "entitaet"],
      "aktivitaet",
      colors.aktivitaet.fill,
      "ressource",
      colors.ressource.fill,
      "treffpunkt",
      colors.treffpunkt.fill,
      fallbackFill,
    ],
    "circle-stroke-color": [
      "match",
      ["get", "entitaet"],
      "aktivitaet",
      colors.aktivitaet.stroke,
      "ressource",
      colors.ressource.stroke,
      "treffpunkt",
      colors.treffpunkt.stroke,
      fallbackStroke,
    ],
  };
}
