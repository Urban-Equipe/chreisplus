import type { QuartierDef } from "../export/load-config";
import { slugifyQuartier } from "../export/slug";
import { effectiveQuartier } from "../geo/effective";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import { occurrences } from "../zeit/occurrences";
import { parseInstant } from "../zeit/parse-instant";
import {
  type BrowseMount,
  openRemainingWindow,
  remainingWindow,
  type TimeWindow,
  windowFor,
} from "../zeit/windows";
import type { FilterState } from "./state";

export type ApplyFilterOptions = {
  mount: BrowseMount;
  now: Date;
  cutPast?: boolean;
  quartiere?: QuartierDef[];
  timeWindow?: TimeWindow;
};

export const entityQuartier = effectiveQuartier;

function matchesKategorien(entity: JoinedEntity, keys: string[]): boolean {
  if (keys.length === 0) {
    return true;
  }
  const raw = entity.kategorien;
  if (!Array.isArray(raw) || raw.length === 0) {
    return false;
  }
  const set = new Set(raw.filter((k): k is string => typeof k === "string"));
  return keys.some((key) => set.has(key));
}

export function applyFilter(
  entities: JoinedEntity[],
  state: FilterState,
  byId: Map<string, JoinedEntity>,
  options?: ApplyFilterOptions,
): JoinedEntity[] {
  const mount = options?.mount ?? "liste";
  const skipZeit = state.typ === "treffpunkt" && mount !== "agenda";
  const cal = skipZeit
    ? null
    : options?.timeWindow !== undefined
      ? options.timeWindow
      : options
        ? windowFor({
            zeit: state.zeit,
            mount: options.mount,
            now: options.now,
          })
        : state.zeit !== null
          ? windowFor({
              zeit: state.zeit,
              mount: "liste",
              now: resolveNow(),
            })
          : null;
  const clock = options?.now ?? resolveNow();
  const cutPast = options?.cutPast ?? true;
  const window =
    cal === null ? null : cutPast ? remainingWindow(cal, clock) : cal;
  const timeWindowEmpty = cal !== null && window === null;
  const remainingOpen =
    cal === null && cutPast ? openRemainingWindow(clock) : null;

  let kreisSlugs: Set<string> | null = null;
  if (state.kreis !== null) {
    const defs = options?.quartiere;
    if (defs === undefined) {
      throw new Error("applyFilter: quartiere required when kreis is set");
    }
    kreisSlugs = new Set(
      defs.filter((q) => q.kreis === state.kreis).map((q) => q.slug),
    );
  }

  return entities.filter((entity) => {
    if (timeWindowEmpty) {
      return false;
    }
    if (window !== null) {
      if (entity.entitaet !== "aktivitaet") {
        return false;
      }
      if (occurrences(entity, window).length === 0) {
        return false;
      }
    }
    if (entity.entitaet === "organisation") {
      return false;
    }
    if (state.typ !== null && entity.entitaet !== state.typ) {
      return false;
    }
    if (!matchesKategorien(entity, state.kategorien)) {
      return false;
    }
    const ortName =
      state.quartier !== null || kreisSlugs !== null
        ? effectiveQuartier(entity, byId)
        : null;
    // A Ressource with no Quartier serves the whole city: it stays in every Ort.
    const citywide = entity.entitaet === "ressource" && ortName === null;
    if (state.quartier !== null && !citywide) {
      if (ortName === null || slugifyQuartier(ortName) !== state.quartier) {
        return false;
      }
    }
    if (kreisSlugs !== null && !citywide) {
      if (ortName === null || !kreisSlugs.has(slugifyQuartier(ortName))) {
        return false;
      }
    }
    if (
      remainingOpen !== null &&
      entity.entitaet === "aktivitaet" &&
      typeof entity.start === "string"
    ) {
      const parsed = parseInstant(entity.start);
      // Date-only starts are all-day events. A clock with no offset is not.
      if (parsed === null) {
        if (entity.start.includes("T")) {
          return false;
        }
      } else if (occurrences(entity, remainingOpen).length === 0) {
        return false;
      }
    }
    return true;
  });
}
