import { canonicalUrl } from "../detail/paths";
import { indexById } from "../detail/related";
import type { KategorieDef, QuartierDef } from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { LIST_TYPES, type ListType } from "../liste/constants";
import type { JoinedEntity } from "../types";
import { karteFilterPath, karteHubPath } from "./paths";

export function karteLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  kategorien: KategorieDef[],
  quartiere: QuartierDef[],
): string[] {
  const locs: string[] = [canonicalUrl(karteHubPath(base), site)];
  const byId = indexById(entities);

  const typs: (ListType | null)[] = [...LIST_TYPES, null];
  for (const kat of kategorien) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [kat.key],
        quartier: null,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId);
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
    }
  }
  for (const q of quartiere) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [],
        quartier: q.slug,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId);
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
    }
  }
  return locs;
}
