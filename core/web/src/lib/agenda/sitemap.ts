import { canonicalUrl } from "../detail/paths";
import { indexById } from "../detail/related";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { LIST_TYPES, type ListType } from "../liste/constants";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import type { ZeitFacette } from "../zeit/windows";
import { agendaFilterPath, agendaHubPath } from "./paths";

export function agendaLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  now: Date = resolveNow(),
): string[] {
  const locs: string[] = [];
  const byId = indexById(entities);
  const typs: (ListType | null)[] = [...LIST_TYPES, null];

  const defaultState: FilterState = {
    typ: null,
    kategorien: [],
    quartier: null,
    zeit: null,
    page: 1,
  };
  const defaultHits = applyFilter(entities, defaultState, byId, {
    mount: "agenda",
    now,
    cutPast: false,
  });
  if (defaultHits.length > 0) {
    locs.push(canonicalUrl(agendaHubPath(base), site));
  }

  for (const typ of LIST_TYPES) {
    const state = { ...defaultState, typ };
    const hits = applyFilter(entities, state, byId, {
      mount: "agenda",
      now,
      cutPast: false,
    });
    if (hits.length > 0) {
      locs.push(canonicalUrl(agendaFilterPath(state, base), site));
    }
  }

  for (const zeit of ["heute", "wochenende", "woche"] satisfies ZeitFacette[]) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [],
        quartier: null,
        zeit,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "agenda",
        now,
        cutPast: false,
      });
      if (hits.length > 0) {
        locs.push(canonicalUrl(agendaFilterPath(state, base), site));
      }
    }
  }

  return locs;
}
