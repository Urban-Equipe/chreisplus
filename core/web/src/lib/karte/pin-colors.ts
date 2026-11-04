import type { EntityTypeKey } from "../theme/types";

/** Every map pin is primary with an ink ring. The type stays in the icon. */
export function pinColorsForEntity(
  _entitaet: string,
  colors: { primary: string; ink: string },
): { pinColor: string; pinStrokeColor: string } {
  return { pinColor: colors.primary, pinStrokeColor: colors.ink };
}

const FALLBACK_INK = "#000000";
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
  const fill = cssOr(read, "--color-primary", fallbackFill);
  const stroke = cssOr(read, "--color-ink", fallbackStroke);
  return {
    aktivitaet: { fill, stroke },
    ressource: { fill, stroke },
    treffpunkt: { fill, stroke },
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
