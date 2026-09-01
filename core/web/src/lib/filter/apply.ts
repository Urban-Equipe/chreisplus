import { stringField } from "../detail/accessors";
import { resolveRef } from "../detail/related";
import { slugifyQuartier } from "../export/slug";
import type { JoinedEntity } from "../types";
import { resolveBuildInstant } from "../zeit/build-instant";
import { occurrences } from "../zeit/occurrences";
import { windowFor, type BrowseMount } from "../zeit/windows";
import type { FilterState } from "./state";

export type ApplyFilterOptions = {
  mount: BrowseMount;
  buildInstant: Date;
};

export function entityQuartier(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  if (entity.entitaet === "treffpunkt") {
    return stringField(entity, "quartier");
  }
  if (entity.entitaet === "aktivitaet") {
    const own = stringField(entity, "quartier");
    if (own !== null) {
      return own;
    }
  }
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") {
    return null;
  }
  return stringField(treffpunkt, "quartier");
}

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
  const window = options
    ? windowFor({
        zeit: state.zeit,
        mount: options.mount,
        buildInstant: options.buildInstant,
      })
    : state.zeit !== null
      ? windowFor({
          zeit: state.zeit,
          mount: "liste",
          buildInstant: resolveBuildInstant(),
        })
      : null;

  return entities.filter((entity) => {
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
    if (state.quartier !== null) {
      const name = entityQuartier(entity, byId);
      if (name === null || slugifyQuartier(name) !== state.quartier) {
        return false;
      }
    }
    return true;
  });
}
