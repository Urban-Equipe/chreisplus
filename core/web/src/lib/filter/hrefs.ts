import type { ListType } from "../liste/constants";
import type { FilterState, ZeitFacette } from "./state";

function resetPage(state: FilterState): FilterState {
  return { ...state, page: 1 };
}

export function withTyp(state: FilterState, typ: ListType | null): FilterState {
  return resetPage({ ...state, typ });
}

export function toggleKategorie(state: FilterState, key: string): FilterState {
  const has = state.kategorien.includes(key);
  const kategorien = has
    ? state.kategorien.filter((k) => k !== key)
    : [...state.kategorien, key].sort((a, b) => a.localeCompare(b));
  return resetPage({ ...state, kategorien });
}

export function withQuartier(
  state: FilterState,
  slug: string | null,
): FilterState {
  return resetPage({ ...state, quartier: slug, kreis: null });
}

export function withKreis(
  state: FilterState,
  n: number | null,
): FilterState {
  return resetPage({ ...state, kreis: n, quartier: null });
}

export function withZeit(
  state: FilterState,
  zeit: ZeitFacette | null,
): FilterState {
  return resetPage({ ...state, zeit });
}

export function withPage(state: FilterState, page: number): FilterState {
  return { ...state, page };
}

export function forPortalType(state: FilterState, typ: ListType): FilterState {
  return resetPage({ ...state, typ, kategorien: [] });
}

export function ensureKategorie(state: FilterState, key: string): FilterState {
  if (state.kategorien.includes(key)) {
    return resetPage(state);
  }
  return toggleKategorie(state, key);
}
