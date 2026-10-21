import type { ListType } from "../liste/constants";
import type { ZeitFacette } from "../zeit/windows";

export type { ZeitFacette } from "../zeit/windows";

export type FilterState = {
  typ: ListType | null;
  kategorien: string[];
  quartier: string | null;
  kreis: number | null;
  zeit: ZeitFacette | null;
  page: number;
};

function filterFacetCount(state: FilterState): number {
  return (
    (state.kategorien.length > 0 ? 1 : 0) +
    (state.quartier !== null ? 1 : 0) +
    (state.kreis !== null ? 1 : 0) +
    (state.zeit !== null ? 1 : 0)
  );
}

/** True for hub and single-facet URLs that sitemap.ts already lists. */
export function filterIsIndexable(
  state: FilterState,
  mount: "liste" | "karte" | "agenda",
): boolean {
  if (state.kategorien.length > 1) {
    return false;
  }
  if (state.zeit !== null && state.typ === "treffpunkt") {
    return false;
  }
  const facets = filterFacetCount(state);
  if (mount === "agenda") {
    return facets === 0 && state.page === 1;
  }
  if (facets > 1) {
    return false;
  }
  if (facets === 1 || state.typ === null) {
    return state.page === 1;
  }
  return mount === "liste" || state.page === 1;
}

export function browseNeedsRequestClock(state: FilterState): boolean {
  return (
    state.zeit !== null || state.typ === null || state.typ === "aktivitaet"
  );
}
