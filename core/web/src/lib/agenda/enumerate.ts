import type { JoinedEntity } from "../types";

export function staticAgendaFilterPaths(
  _entities: JoinedEntity[],
  _keys: string[],
  _quartierSlugs: string[],
): { params: { pfad: string } }[] {
  return [];
}
