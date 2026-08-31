import { canonicalUrl } from "../detail/paths";
import type { JoinedEntity } from "../types";
import { LIST_TYPES, PAGE_SIZE } from "./constants";
import { paginate } from "./paginate";
import { listHubPath, listPagePath } from "./paths";
import { sortByTitelDe } from "./sort";

export function listLocs(entities: JoinedEntity[], base: string, site: string | null): string[] {
  const locs: string[] = [canonicalUrl(listHubPath(base), site)];

  for (const type of LIST_TYPES) {
    const ofType = sortByTitelDe(entities.filter((e) => e.entitaet === type));
    const { totalPages } = paginate(ofType, PAGE_SIZE, 1);
    for (let page = 1; page <= totalPages; page++) {
      locs.push(canonicalUrl(listPagePath(type, page, base), site));
    }
  }

  return locs;
}
