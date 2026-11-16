import { indexById } from "../detail/related";
import { kreisNumbers, type QuartierDef } from "../export/load-config";
import { LIST_TYPES, type ListType, PAGE_SIZE } from "../liste/constants";
import { paginate } from "../liste/paginate";
import { sortByTitelDe } from "../liste/sort";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import type { ZeitFacette } from "../zeit/windows";
import { applyFilter } from "./apply";
import { serializeFilterPath } from "./parse";
import { browseNeedsRequestClock, type FilterState } from "./state";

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

export function enumerateFilterStates(
  keys: string[],
  quartierSlugs: string[],
  kreisNs: number[] = [],
): FilterState[] {
  const typs: (ListType | null)[] = [null, ...LIST_TYPES];
  const kats = categorySubsets(keys);
  const places: { quartier: string | null; kreis: number | null }[] = [
    { quartier: null, kreis: null },
    ...quartierSlugs.map((slug) => ({ quartier: slug, kreis: null })),
    ...kreisNs.map((n) => ({ quartier: null, kreis: n })),
  ];
  const zeiten: (ZeitFacette | null)[] = [null, "heute", "wochenende", "woche"];
  const out: FilterState[] = [];
  for (const typ of typs) {
    for (const kategorien of kats) {
      for (const place of places) {
        for (const zeit of zeiten) {
          if (
            typ === null &&
            kategorien.length === 0 &&
            place.quartier === null &&
            place.kreis === null &&
            zeit === null
          ) {
            continue;
          }
          out.push({
            typ,
            kategorien,
            quartier: place.quartier,
            kreis: place.kreis,
            zeit,
            page: 1,
          });
        }
      }
    }
  }
  return out;
}

export function staticFilterPathsWithHits(
  entities: JoinedEntity[],
  keys: string[],
  quartiere: QuartierDef[],
  mount: FilterMount,
): { params: { pfad: string } }[] {
  if (mount === "agenda") {
    return [];
  }
  const byId = indexById(entities);
  const now = resolveNow();
  const paths: { params: { pfad: string } }[] = [];
  const seen = new Set<string>();
  const slugs = quartiere.map((q) => q.slug);
  const knrs = kreisNumbers(quartiere);
  for (const state of enumerateFilterStates(keys, slugs, knrs)) {
    if (browseNeedsRequestClock(state)) continue;
    const hits = sortByTitelDe(
      applyFilter(entities, state, byId, {
        mount,
        now,
        cutPast: false,
        quartiere,
      }),
    );
    if (hits.length === 0) continue;
    const { totalPages } = paginate(hits, PAGE_SIZE, 1);
    const page1 = serializeFilterPath(state).join("/");
    if (!seen.has(page1)) {
      paths.push({ params: { pfad: page1 } });
      seen.add(page1);
    }
    if (mount === "liste" && state.typ !== "ressource") {
      for (let n = 2; n <= totalPages; n += 1) {
        const pfad = serializeFilterPath({ ...state, page: n }).join("/");
        if (!seen.has(pfad)) {
          paths.push({ params: { pfad } });
          seen.add(pfad);
        }
      }
    }
  }
  // Availability floor: type page 1 without facets (design §3.7), even when 0 hits
  // (e.g. /de/agenda/treffpunkt/ — agenda keeps only Aktivitäten).
  for (const typ of LIST_TYPES) {
    if (typ === "aktivitaet") continue;
    const pfad = serializeFilterPath({
      typ,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    }).join("/");
    if (!seen.has(pfad)) {
      paths.push({ params: { pfad } });
      seen.add(pfad);
    }
  }
  return paths;
}

export function staticFilterPaths(
  entities: JoinedEntity[],
  keys: string[],
  quartiere: QuartierDef[],
): { params: { pfad: string } }[] {
  return staticFilterPathsWithHits(entities, keys, quartiere, "liste");
}
