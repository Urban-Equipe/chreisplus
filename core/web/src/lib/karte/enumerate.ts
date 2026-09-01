import { indexById } from "../detail/related";
import { applyFilter } from "../filter/apply";
import type { JoinedEntity } from "../types";
import { enumerateFilterStates } from "../filter/enumerate";
import { serializeFilterPath } from "../filter/parse";
import { resolveBuildInstant } from "../zeit/build-instant";

export function staticMapFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
): { params: { pfad: string } }[] {
  const byId = indexById(entities);
  const buildInstant = resolveBuildInstant();
  const paths: { params: { pfad: string } }[] = [];
  for (const state of enumerateFilterStates(keys, quartierSlugs)) {
    applyFilter(entities, state, byId, { mount: "karte", buildInstant });
    paths.push({ params: { pfad: serializeFilterPath(state).join("/") } });
  }
  return paths;
}
