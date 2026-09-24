import { exportHref } from "../export/build";
import { filterHeading } from "../filter/heading";
import { parseFilterPath, serializeFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";
import type { BrowseMount } from "../zeit/windows";

export const ABO_FILTER_VERSION = 1 as const;

export function normalizeAboState(
  state: FilterState,
  mount: BrowseMount,
): FilterState {
  return {
    typ: mount === "agenda" && state.typ === null ? "aktivitaet" : state.typ,
    kategorien: [...new Set(state.kategorien)].sort((a, b) =>
      a.localeCompare(b),
    ),
    quartier: state.quartier,
    kreis: state.kreis,
    zeit: null,
    page: 1,
  };
}

export function serializeAboFilter(state: FilterState, mount: BrowseMount) {
  const normalized = normalizeAboState(state, mount);
  const segments = serializeFilterPath(normalized);
  return {
    filterVersion: ABO_FILTER_VERSION,
    filterPath: segments.length === 0 ? "/" : `/${segments.join("/")}/`,
  };
}

export function parseAboFilter(
  version: number,
  path: string,
  allowedKeys: Set<string>,
  quartierSlugs: Set<string>,
  allowedKreis: Set<number>,
): FilterState | null {
  if (
    version !== ABO_FILTER_VERSION ||
    !path.startsWith("/") ||
    !path.endsWith("/")
  )
    return null;
  const segments = path === "/" ? [] : path.split("/").filter(Boolean);
  const parsed = parseFilterPath(
    segments,
    allowedKeys,
    quartierSlugs,
    allowedKreis,
    {
      allowRoot: true,
    },
  );
  if (parsed === null || parsed.page !== 1 || parsed.zeit !== null) return null;
  return serializeAboFilter(parsed, "liste").filterPath === path
    ? parsed
    : null;
}

export function aboScopeHeading(
  state: FilterState,
  labels: Map<string, string>,
  quartiers: Map<string, string>,
): string {
  return filterHeading(state, labels, quartiers) || "Alle neuen Einträge";
}

export function exactCalendarHref(
  state: FilterState,
  base: string,
): string | null {
  if (
    state.typ !== "aktivitaet" ||
    state.quartier !== null ||
    state.kreis !== null
  )
    return null;
  if (state.kategorien.length === 0)
    return exportHref(base, "export/aktivitaeten.ics");
  if (state.kategorien.length === 1) {
    return exportHref(base, `export/kategorie/${state.kategorien[0]}.ics`);
  }
  return null;
}
