import { canonicalUrl } from "../detail/paths";
import { indexById } from "../detail/related";
import {
  type KategorieDef,
  kreisNumbers,
  type QuartierDef,
} from "../export/load-config";
import { applyFilter } from "../filter/apply";
import { filterPagePath } from "../filter/paths";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import type { ZeitFacette } from "../zeit/windows";
import { LIST_TYPES, type ListType, PAGE_SIZE } from "./constants";
import { paginate } from "./paginate";
import { listHubPath, listPagePath } from "./paths";
import { sortByTitelDe } from "./sort";

export function listLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  kategorien: KategorieDef[],
  quartiere: QuartierDef[],
  now: Date = resolveNow(),
): string[] {
  const locs: string[] = [canonicalUrl(listHubPath(base), site)];
  const byId = indexById(entities);

  for (const type of LIST_TYPES) {
    if (type === "aktivitaet") {
      const remaining = sortByTitelDe(
        applyFilter(
          entities,
          {
            typ: "aktivitaet",
            kategorien: [],
            quartier: null,
            kreis: null,
            zeit: null,
            page: 1,
          },
          byId,
          { mount: "liste", now, quartiere },
        ),
      );
      locs.push(canonicalUrl(listPagePath("aktivitaet", 1, base), site));
      const { totalPages } = paginate(remaining, PAGE_SIZE, 1);
      for (let page = 2; page <= totalPages; page += 1) {
        locs.push(canonicalUrl(listPagePath("aktivitaet", page, base), site));
      }
      continue;
    }
    const ofType = sortByTitelDe(entities.filter((e) => e.entitaet === type));
    // Ressourcen are one page of sections.
    const { totalPages } =
      type === "ressource" ? { totalPages: 1 } : paginate(ofType, PAGE_SIZE, 1);
    for (let page = 1; page <= totalPages; page += 1) {
      locs.push(canonicalUrl(listPagePath(type, page, base), site));
    }
  }

  const typs: (ListType | null)[] = [...LIST_TYPES, null];
  for (const kat of kategorien) {
    for (const typ of typs) {
      // The Ressourcen page filters by Ort only.
      if (typ === "ressource") {
        continue;
      }
      const state: FilterState = {
        typ,
        kategorien: [kat.key],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(filterPagePath(state, base), site));
    }
  }
  for (const q of quartiere) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [],
        quartier: q.slug,
        kreis: null,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(filterPagePath(state, base), site));
    }
  }
  for (const knr of kreisNumbers(quartiere)) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [],
        quartier: null,
        kreis: knr,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(filterPagePath(state, base), site));
    }
  }
  for (const zeit of ["heute", "wochenende", "woche"] satisfies ZeitFacette[]) {
    for (const typ of typs) {
      if (typ === "treffpunkt") {
        continue;
      }
      const state: FilterState = {
        typ,
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        cutPast: false,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(filterPagePath(state, base), site));
    }
  }
  return locs;
}
