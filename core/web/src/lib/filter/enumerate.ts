import { indexById } from "../detail/related";
import { LIST_TYPES, PAGE_SIZE, type ListType } from "../liste/constants";
import { paginate } from "../liste/paginate";
import { sortByTitelDe } from "../liste/sort";
import type { JoinedEntity } from "../types";
import { resolveBuildInstant } from "../zeit/build-instant";
import type { ZeitFacette } from "../zeit/windows";
import { applyFilter } from "./apply";
import { serializeFilterPath } from "./parse";
import type { FilterState } from "./state";

export type FilterMount = "liste" | "karte" | "agenda";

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
  const zeiten: (ZeitFacette | null)[] = [null, "heute", "wochenende", "woche"];
  const out: FilterState[] = [];
  for (const typ of typs) {
    for (const kategorien of kats) {
      for (const quartier of quartiers) {
        for (const zeit of zeiten) {
          if (
            typ === null &&
            kategorien.length === 0 &&
            quartier === null &&
            zeit === null
          ) {
            continue;
          }
          out.push({ typ, kategorien, quartier, zeit, page: 1 });
        }
      }
    }
  }
  return out;
}

export function staticFilterPathsWithHits(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
  mount: FilterMount,
): { params: { pfad: string } }[] {
  const byId = indexById(entities);
  const buildInstant = resolveBuildInstant(process.env, () => new Date(), "build");
  const paths: { params: { pfad: string } }[] = [];
  for (const state of enumerateFilterStates(keys, quartierSlugs)) {
    const hits = sortByTitelDe(
      applyFilter(entities, state, byId, { mount, buildInstant }),
    );
    if (hits.length === 0) continue;
    const { totalPages } = paginate(hits, PAGE_SIZE, 1);
    paths.push({ params: { pfad: serializeFilterPath(state).join("/") } });
    if (mount === "liste") {
      for (let n = 2; n <= totalPages; n += 1) {
        paths.push({
          params: { pfad: serializeFilterPath({ ...state, page: n }).join("/") },
        });
      }
    }
  }
  return paths;
}

export function staticFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartierSlugs: string[],
): { params: { pfad: string } }[] {
  return staticFilterPathsWithHits(entities, keys, quartierSlugs, "liste");
}
