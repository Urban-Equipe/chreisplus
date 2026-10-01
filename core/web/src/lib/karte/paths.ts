import { agendaFilterPath } from "../agenda/paths";
import { basePrefix } from "../base-prefix";
import { serializeFilterPath } from "../filter/parse";
import { filterPagePath } from "../filter/paths";
import type { FilterState } from "../filter/state";

export function karteHubPath(base: string): string {
  return `${basePrefix(base)}de/karte/`;
}

export function karteFilterPath(state: FilterState, base: string): string {
  const page1 = { ...state, page: 1 };
  const segs = serializeFilterPath(page1);
  const hub = karteHubPath(base);
  if (segs.length === 0) {
    return hub;
  }
  return `${hub}${segs.join("/")}/`;
}

export function toggleListeHref(state: FilterState, base: string): string {
  return filterPagePath({ ...state, page: 1 }, base);
}

export function toggleKarteHref(state: FilterState, base: string): string {
  return karteFilterPath(state, base);
}

export function toggleAgendaHref(state: FilterState, base: string): string {
  return agendaFilterPath(state, base);
}
