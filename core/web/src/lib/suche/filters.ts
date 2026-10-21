import { normalizeQuery } from "./query";

export const SUCHE_SCOPE_EVENT = "suche-scope";

export type SucheScope = "" | "aktivitaet" | "ressource" | "treffpunkt";

export function parseSucheScope(raw: string | null | undefined): SucheScope {
  if (raw === "aktivitaet" || raw === "ressource" || raw === "treffpunkt") {
    return raw;
  }
  return "";
}

/** Mobile “Nur in” row. Focus opens it; blur keeps it when the field has text; closing the menu always hides it. */
export function nextFilterRowOpen(
  event: "focus" | "blur" | "menu-close",
  query: string,
): boolean {
  if (event === "focus") return true;
  if (event === "menu-close") return false;
  return normalizeQuery(query) !== "";
}

export function hitInScope(
  entitaet: string | undefined,
  scope: SucheScope,
): boolean {
  if (scope === "") return true;
  return entitaet === scope;
}
