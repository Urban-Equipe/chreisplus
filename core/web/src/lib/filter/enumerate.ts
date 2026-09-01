import { indexById } from "../detail/related";
import { LIST_TYPES, PAGE_SIZE, type ListType } from "../liste/constants";
import { paginate } from "../liste/paginate";
import { sortByTitelDe } from "../liste/sort";
import type { JoinedEntity } from "../types";
import { applyFilter } from "./apply";
import { serializeFilterPath } from "./parse";
import type { FilterState } from "./state";

function categorySubsets(keys: string[]): string[][] {
  const sorted = [...keys].sort((a, b) => a.localeCompare(b));
  const out: string[][] = [[]];
  for (const key of sorted) {
    const extra = out.map((subset) => [...subset, key]);
    out.push(...extra);
  }
  return out;
}

export function enumerateFilterStates(keys: string[], quartierSlugs: string[]): FilterState[] {
  const typs: (ListType | null)[] = [null, ...LIST_TYPES];
  const kats = categorySubsets(keys);
  const quartiers: (string | null)[] = [null, ...quartierSlugs];
  const out: FilterState[] = [];
  for (const typ of typs) {
    for (const kategorien of kats) {
      for (const quartier of quartiers) {
        if (typ === null && kategorien.length === 0 && quartier === null) {
          continue;
        }
        out.push({ typ, kategorien, quartier, zeit: null, page: 1 });
      }
    }
  }
  return out;
}

export function staticFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
): { params: { pfad: string } }[] {
  const byId = indexById(entities);
  const paths: { params: { pfad: string } }[] = [];
  for (const state of enumerateFilterStates(keys, quartierSlugs)) {
    const hits = sortByTitelDe(applyFilter(entities, state, byId));
    const { totalPages } = paginate(hits, PAGE_SIZE, 1);
    paths.push({ params: { pfad: serializeFilterPath(state).join("/") } });
    for (let n = 2; n <= totalPages; n += 1) {
      paths.push({
        params: { pfad: serializeFilterPath({ ...state, page: n }).join("/") },
      });
    }
  }
  return paths;
}
