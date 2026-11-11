/**
 * Quartier facts for the Ort & Anreise band and the Treffpunkt link row
 * (spec 2026-11-11 «Detailseiten B2», §5.2 and §8.2).
 */
import type { QuartierDef } from "../export/load-config";
import { slugifyQuartier } from "../export/slug";
import type { FilterState } from "../filter/state";
import { karteFilterPath } from "../karte/paths";

export type QuartierInfo = { name: string; slug: string; kreis: number | null };

/** The configured Quartier for a name, or null when it is not configured. */
export function quartierInfo(
  name: string | null,
  quartiere: readonly QuartierDef[],
): QuartierInfo | null {
  if (name === null) {
    return null;
  }
  const slug = slugifyQuartier(name);
  const def = quartiere.find((entry) => entry.slug === slug);
  return def === undefined
    ? null
    : { name: def.name, slug: def.slug, kreis: def.kreis };
}

/** "Weitere Treffpunkte in {Quartier}": the Treffpunkte map, filtered by Quartier. */
export function weitereTreffpunkteHref(
  quartier: QuartierInfo,
  base: string,
): string {
  const state: FilterState = {
    typ: "treffpunkt",
    kategorien: [],
    quartier: quartier.slug,
    kreis: null,
    zeit: null,
    page: 1,
  };
  return karteFilterPath(state, base);
}
