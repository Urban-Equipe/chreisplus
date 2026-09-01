import { agendaFilterPath } from "../agenda/paths";
import { filterPagePath } from "../filter/paths";
import { serializeFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";

function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function karteHubPath(base: string): string {
  return `${prefix(base)}de/karte/`;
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
