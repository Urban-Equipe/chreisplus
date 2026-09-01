import type { JoinedEntity } from "../types";
import { enumerateFilterStates } from "../filter/enumerate";
import { serializeFilterPath } from "../filter/parse";

export function staticMapFilterPaths(
  _entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
): { params: { pfad: string } }[] {
  const paths: { params: { pfad: string } }[] = [];
  for (const state of enumerateFilterStates(keys, quartierSlugs)) {
    paths.push({ params: { pfad: serializeFilterPath(state).join("/") } });
  }
  return paths;
}
