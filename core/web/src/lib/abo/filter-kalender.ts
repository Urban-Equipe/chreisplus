import { basePrefix } from "../base-prefix";
import { indexById } from "../detail/related";
import { buildCalendarIcs } from "../export/ics";
import type { QuartierDef } from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";
import { serializeAboFilter } from "./canonical-filter";

const KALENDER_PREFIX = "de/kalender/filter/";

/**
 * The filter calendar exists for every Aktivitäten scope: whole city or a
 * Kreis or Quartier, with any set of categories. Other types have no dates.
 */
export function hasFilterKalender(state: FilterState): boolean {
  return state.typ === "aktivitaet";
}

/**
 * Site-relative path of the calendar for a canonical Abo filter path:
 * `/aktivitaet/kreis/4/` becomes `de/kalender/filter/aktivitaet/kreis/4/`,
 * with the trailing slash like the detail calendars.
 */
export function filterKalenderPath(filterPath: string): string {
  return `${KALENDER_PREFIX}${filterPath.replace(/^\//, "")}`;
}

/**
 * Base-prefixed href of the calendar for a browse state, or null when the
 * scope has no dated entries.
 */
export function filterKalenderHref(
  state: FilterState,
  mount: "liste" | "karte" | "agenda",
  base: string,
): string | null {
  const { filterPath } = serializeAboFilter(state, mount);
  const normalizedTyp =
    mount === "agenda" && state.typ === null ? "aktivitaet" : state.typ;
  if (!hasFilterKalender({ ...state, typ: normalizedTyp })) {
    return null;
  }
  return `${basePrefix(base)}${filterKalenderPath(filterPath)}`;
}

/**
 * The `webcal:` form of an absolute https calendar URL, so calendar apps
 * subscribe instead of importing once. Relative hrefs stay unchanged.
 */
export function webcalHref(href: string, siteOrigin: string | null): string {
  if (siteOrigin === null) {
    return href;
  }
  const absolute = new URL(href, `${siteOrigin}/`);
  return `webcal://${absolute.host}${absolute.pathname}`;
}

/**
 * Reads the catch-all route parameter (`aktivitaet/kreis/4`) back into a
 * canonical Abo filter path (`/aktivitaet/kreis/4/`).
 */
export function filterPathFromKalenderParam(
  param: string | undefined,
): string | null {
  const trimmed = (param ?? "").replace(/^\/+|\/+$/g, "");
  if (trimmed.length === 0) {
    return "/";
  }
  if (trimmed.includes("//")) {
    return null;
  }
  return `/${trimmed}/`;
}

export function buildFilterKalender(input: {
  entities: JoinedEntity[];
  state: FilterState;
  quartiere: QuartierDef[];
  calName: string;
  now: Date;
}): string {
  const byId = indexById(input.entities);
  const hits = applyFilter(input.entities, input.state, byId, {
    mount: "liste",
    now: input.now,
    cutPast: false,
    quartiere: input.quartiere,
  });
  return buildCalendarIcs(hits, input.calName, byId);
}
