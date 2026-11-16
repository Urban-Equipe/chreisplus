import { filterHeading } from "../filter/heading";
import { parseFilterPath, serializeFilterPath } from "../filter/parse";
import { filterSentence } from "../filter/sentence";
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

export type AboScopeMaps = {
  satzByKey: Map<string, string>;
  quartierNameBySlug: Map<string, string>;
  kreisByQuartierSlug: Map<string, number>;
};

/**
 * The Abo scope as the filter sentence without its date: “Aktivitäten im
 * Kreis 4 zum Spielen”. Time never belongs to an Abo.
 */
export function aboScopeSentence(
  state: FilterState,
  maps: AboScopeMaps,
): string {
  const parts = filterSentence({
    state: { ...state, zeit: null },
    // Ressourcen have no themes: “Ressourcen im Kreis 4”.
    mount: state.typ === "ressource" ? "ressourcen" : "agenda",
    count: null,
    von: null,
    today: "1970-01-01",
    ...maps,
  });
  return parts
    .filter((part) =>
      part.kind === "value" ? part.section !== "datum" : part.text !== " ab ",
    )
    .map((part) => part.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
