import { canonicalUrl } from "../detail/paths";
import { indexById } from "../detail/related";
import {
  type KategorieDef,
  kreisNumbers,
  type QuartierDef,
} from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { LIST_TYPES, type ListType } from "../liste/constants";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import type { ZeitFacette } from "../zeit/windows";
import { karteFilterPath, karteHubPath } from "./paths";

export function karteLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  kategorien: KategorieDef[],
  quartiere: QuartierDef[],
  now: Date = resolveNow(),
): string[] {
  const locs: string[] = [canonicalUrl(karteHubPath(base), site)];
  const byId = indexById(entities);

  for (const typ of LIST_TYPES) {
    const state: FilterState = {
      typ,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    };
    const hits = applyFilter(entities, state, byId, {
      mount: "karte",
      now,
      quartiere,
    });
    if (typ === "aktivitaet" || hits.length > 0) {
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
    }
  }

  const typs: (ListType | null)[] = [...LIST_TYPES, null];
  for (const kat of kategorien) {
    for (const typ of typs) {
      const state: FilterState = {
        typ,
        kategorien: [kat.key],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "karte",
        now,
        quartiere,
      });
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
        kreis: null,
        zeit: null,
        page: 1,
      };
      const hits = applyFilter(entities, state, byId, {
        mount: "karte",
        now,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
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
        mount: "karte",
        now,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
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
        mount: "karte",
        now,
        cutPast: false,
        quartiere,
      });
      if (hits.length === 0) {
        continue;
      }
      locs.push(canonicalUrl(karteFilterPath(state, base), site));
    }
  }
  return locs;
}
