import type { FeatureCollection } from "geojson";

import { TYPE_LABEL } from "../liste/constants";
import type { EntityTypeKey } from "../theme/types";

export type TypePinColors = {
  ink: string;
  types: Record<EntityTypeKey, { fill: string }>;
};

/** Detail and filtered map pages pass the entity type fill with an ink ring. */
export function pinColorsForEntity(
  entitaet: string,
  colors: TypePinColors,
): { pinColor: string; pinStrokeColor: string } {
  if (
    entitaet === "aktivitaet" ||
    entitaet === "ressource" ||
    entitaet === "treffpunkt"
  ) {
    return {
      pinColor: colors.types[entitaet].fill,
      pinStrokeColor: colors.ink,
    };
  }
  return {
    pinColor: colors.types.treffpunkt.fill,
    pinStrokeColor: colors.ink,
  };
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
  const stroke = cssOr(read, "--color-ink", fallbackStroke);
  return {
    aktivitaet: {
      fill: cssOr(read, "--color-type-aktivitaet", fallbackFill),
      stroke,
    },
    ressource: {
      fill: cssOr(read, "--color-type-ressource", fallbackFill),
      stroke,
    },
    treffpunkt: {
      fill: cssOr(read, "--color-type-treffpunkt", fallbackFill),
      stroke,
    },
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

export type TypeCounts = Record<EntityTypeKey, number>;

export function typeCountsFromFeatures(
  collection: FeatureCollection,
): TypeCounts {
  const counts: TypeCounts = { treffpunkt: 0, aktivitaet: 0, ressource: 0 };
  for (const feature of collection.features) {
    const entitaet = feature.properties?.entitaet;
    if (entitaet === "treffpunkt") {
      counts.treffpunkt += 1;
    } else if (entitaet === "aktivitaet") {
      counts.aktivitaet += 1;
    } else if (entitaet === "ressource") {
      counts.ressource += 1;
    }
  }
  return counts;
}

const PLURAL_HEADING: Record<EntityTypeKey, string> = {
  treffpunkt: "Treffpunkte",
  aktivitaet: "Aktivitäten",
  ressource: "Ressourcen",
};

function countPhrase(type: EntityTypeKey, count: number): string {
  if (count === 1) return `1 ${TYPE_LABEL[type]}`;
  return `${count} ${PLURAL_HEADING[type]}`;
}

/** Screen reader label for the map canvas when pins are present. */
export function mapContainerAriaLabel(counts: TypeCounts): string {
  const parts: string[] = [];
  for (const type of ["treffpunkt", "aktivitaet", "ressource"] as const) {
    const count = counts[type];
    if (count > 0) parts.push(countPhrase(type, count));
  }
  if (parts.length === 0) return "Karte";
  return `Karte: ${parts.join(", ")}`;
}
