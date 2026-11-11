/**
 * The type of place shown in the Treffpunkt type strip (spec 2026-11-11
 * «Detailseiten B2», §8.1): mapped from the Quelle, no per-entry override.
 * Without a known Quelle the strip says "Treffpunkt" with the generic pin.
 */
import type { JoinedEntity } from "../types";

export type TreffpunktArtKey =
  | "spielplatz"
  | "park"
  | "gemeinschaftszentrum"
  | "quartiertreff"
  | "jugendtreff"
  | "treffpunkt";

export type TreffpunktArt = {
  key: TreffpunktArtKey;
  label: string;
};

const BY_SOURCE: Readonly<Record<string, TreffpunktArt>> = {
  "stadt-zuerich-spielplaetze": { key: "spielplatz", label: "Spielplatz" },
  "stadt-zuerich-park": { key: "park", label: "Park" },
  "gz-zh-standorte": {
    key: "gemeinschaftszentrum",
    label: "Gemeinschaftszentrum",
  },
  "stadt-zuerich-quartiertreff": {
    key: "quartiertreff",
    label: "Quartiertreff",
  },
  "stadt-zuerich-jugendtreff": { key: "jugendtreff", label: "Jugendtreff" },
};

const GENERIC: TreffpunktArt = { key: "treffpunkt", label: "Treffpunkt" };

export function treffpunktArt(
  entity: Pick<JoinedEntity, "source">,
): TreffpunktArt {
  return BY_SOURCE[entity.source] ?? GENERIC;
}

/**
 * Ink stroke pictograms on a 48 × 48 grid, stroke 3, square caps. Spielplatz
 * is the one drawn on the canvas «Chreis+ Detailseiten»; the others follow it.
 */
export const TREFFPUNKT_ART_ICONS: Readonly<Record<TreffpunktArtKey, string>> =
  {
    spielplatz:
      "M10 42V10M20 42V10M10 17h10M10 25h10M10 33h10M20 10h5l15 26v6M4 42h40",
    park: "M24 42V27M24 33l-6-5M13 17a11 11 0 1 0 22 0a11 11 0 1 0-22 0M4 42h40",
    gemeinschaftszentrum: "M8 42V20L24 8l16 12v22M4 42h40M19 42V30h10v12",
    quartiertreff: "M6 8h24v16H16l-6 6v-6H6zM36 18h6v16h-4v6l-6-6H20v-6",
    jugendtreff:
      "M6 28h36M10 28c0 4 2 6 6 6h16c4 0 6-2 6-6M13 40a3 3 0 1 0 6 0a3 3 0 1 0-6 0M29 40a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 20l6-12 6 12",
    treffpunkt:
      "M24 44S10 30 10 19a14 14 0 0 1 28 0c0 11-14 25-14 25zM19 19a5 5 0 1 0 10 0a5 5 0 1 0-10 0",
  };
