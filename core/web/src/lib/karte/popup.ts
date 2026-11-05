import { TYPE_LABEL } from "../liste/constants";
import type { EntityTypeKey } from "../theme/types";

export type PopupEntry = { href: string; titel: string };

type RenderedPin = {
  type?: string;
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown> | null;
};

function popupTitle(entitaet: unknown, titel: string): string {
  if (
    entitaet === "aktivitaet" ||
    entitaet === "ressource" ||
    entitaet === "treffpunkt"
  ) {
    return `${TYPE_LABEL[entitaet as EntityTypeKey]}: ${titel}`;
  }
  return titel;
}

export function popupEntries(
  features: readonly RenderedPin[] | undefined,
): PopupEntry[] {
  if (!features) return [];
  return features.flatMap((feature) => {
    if (feature.geometry?.type !== "Point") return [];
    const href = feature.properties?.href;
    const titel = feature.properties?.titel;
    const entitaet = feature.properties?.entitaet;
    return typeof href === "string" && typeof titel === "string"
      ? [{ href, titel: popupTitle(entitaet, titel) }]
      : [];
  });
}
