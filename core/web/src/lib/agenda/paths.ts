import { basePrefix } from "../base-prefix";
import { serializeFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";

export function agendaHubPath(base: string): string {
  return `${basePrefix(base)}de/agenda/`;
}

export function agendaFilterPath(
  state: FilterState,
  base: string,
  von: string | null = null,
): string {
  const segs = serializeFilterPath({ ...state, zeit: null, page: 1 });
  if (von !== null) {
    segs.push("von", von);
  }
  const hub = agendaHubPath(base);
  if (segs.length === 0) {
    return hub;
  }
  return `${hub}${segs.join("/")}/`;
}
