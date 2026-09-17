import type {
  EntityTypeKey,
  ThemeTypeColors,
} from "../theme/types";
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
