import { filterHeading, filterMetaDescription } from "../filter/heading";
import type { FilterState } from "../filter/state";

export function kartePageTitle(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  return `${filterHeading(state, labelByKey, quartierNameBySlug)} – Karte`;
}

export function karteMetaDescription(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  const desc = filterMetaDescription(
    { ...state, page: 1 },
    labelByKey,
    quartierNameBySlug,
  );
  return desc.replace(/Liste/g, "Karte");
}
