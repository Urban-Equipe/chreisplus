import { staticFilterPathsWithHits } from "../filter/enumerate";
import type { JoinedEntity } from "../types";

export function staticAgendaFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
): { params: { pfad: string } }[] {
  return staticFilterPathsWithHits(entities, keys, quartierSlugs, "agenda");
}
