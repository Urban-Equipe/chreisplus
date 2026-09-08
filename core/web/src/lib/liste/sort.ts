import { slugOf, titelDe } from "../detail/accessors";
import type { JoinedEntity } from "../types";

export function compareByTitelDe(a: JoinedEntity, b: JoinedEntity): number {
  const titleCompare = titelDe(a).localeCompare(titelDe(b), "de", {
    sensitivity: "base",
  });
  if (titleCompare !== 0) {
    return titleCompare;
  }
  return slugOf(a).localeCompare(slugOf(b));
}

export function sortByTitelDe(entities: JoinedEntity[]): JoinedEntity[] {
  return [...entities].sort(compareByTitelDe);
}
