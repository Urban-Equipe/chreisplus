import type { JoinedEntity } from "../types";
import { slugOf } from "./accessors";
import type { RoutedType } from "./paths";

const ROUTED_TYPES = new Set<RoutedType>([
  "treffpunkt",
  "aktivitaet",
  "ressource",
]);

export function assertUniqueSlugs(entities: JoinedEntity[]): void {
  const seen = new Map<string, string>();

  for (const entity of entities) {
    if (!ROUTED_TYPES.has(entity.entitaet as RoutedType)) {
      continue;
    }

    const key = `${entity.entitaet}:${slugOf(entity)}`;
    const existingId = seen.get(key);
    if (existingId !== undefined) {
      throw new Error(
        `Duplicate slug for ${entity.entitaet}: ${existingId} and ${entity.id}`,
      );
    }
    seen.set(key, entity.id);
  }
}
