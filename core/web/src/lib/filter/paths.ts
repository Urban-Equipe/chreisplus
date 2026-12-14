import { agendaHubPath } from "../agenda/paths";
import { listHubPath } from "../liste/paths";
import { serializeFilterPath } from "./parse";
import type { FilterState } from "./state";

/**
 * The browse page for a filter state. Aktivitäten have no list view: they
 * live in the Agenda (the Karte is reached from there), so their states go to
 * the Agenda path. A `zeit` facet stays in the path for the Agenda route to
 * resolve to a day.
 */
export function filterPagePath(state: FilterState, base: string): string {
  if (state.typ === "aktivitaet") {
    const segs = serializeFilterPath({ ...state, page: 1 });
    return `${agendaHubPath(base)}${segs.join("/")}/`;
  }
  const segs = serializeFilterPath(state);
  if (segs.length === 0) {
    return listHubPath(base);
  }
  return `${listHubPath(base)}${segs.join("/")}/`;
}
