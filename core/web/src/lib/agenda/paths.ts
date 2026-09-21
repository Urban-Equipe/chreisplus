import { serializeFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";

function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function agendaHubPath(base: string): string {
  return `${prefix(base)}de/agenda/`;
}

export function agendaFilterPath(state: FilterState, base: string): string {
  const segs = serializeFilterPath({ ...state, zeit: null, page: 1 });
  const hub = agendaHubPath(base);
  if (segs.length === 0) {
    return hub;
  }
  return `${hub}${segs.join("/")}/`;
}
