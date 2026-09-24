import type { QuartierDef } from "../export/load-config";
import { staticFilterPathsWithHits } from "../filter/enumerate";
import type { JoinedEntity } from "../types";

export function staticMapFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartiere: QuartierDef[],
): { params: { pfad: string } }[] {
  return staticFilterPathsWithHits(entities, keys, quartiere, "karte");
}
