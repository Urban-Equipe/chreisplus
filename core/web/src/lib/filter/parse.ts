import { LIST_TYPES, type ListType } from "../liste/constants";
import type { FilterState, ZeitFacette } from "./state";

const KEY_RE = /^[a-z0-9_-]+$/;
const TYPE_SET = new Set<string>(LIST_TYPES);
const ZEIT_FACETTEN = new Set<ZeitFacette>(["heute", "wochenende", "woche"]);

function sortedUnique(keys: string[]): string[] | null {
  if (keys.length === 0) {
    return null;
  }
  const unique = [...new Set(keys)];
  if (unique.length !== keys.length) {
    return null;
  }
  const sorted = [...keys].sort((a, b) => a.localeCompare(b));
  if (sorted.some((key, i) => key !== keys[i])) {
    return null;
  }
  return keys;
}

export function serializeFilterPath(state: FilterState): string[] {
  const segs: string[] = [];
  if (state.typ !== null) {
    segs.push(state.typ);
  }
  if (state.kategorien.length > 0) {
    segs.push(
      "kategorie",
      [...state.kategorien].sort((a, b) => a.localeCompare(b)).join("+"),
    );
  }
  if (state.kreis !== null) {
    segs.push("kreis", String(state.kreis));
  } else if (state.quartier !== null) {
    segs.push("quartier", state.quartier);
  }
  if (state.zeit !== null) {
    segs.push("zeit", state.zeit);
  }
  if (state.page >= 2) {
    segs.push(String(state.page));
  }
  return segs;
}

export type ParseFilterOptions = { allowRoot?: boolean };

export function parseFilterPath(
  segments: string[],
  allowedKeys: Set<string>,
  quartierSlugs: Set<string>,
  allowedKreis: Set<number> = new Set(),
  options: ParseFilterOptions = {},
): FilterState | null {
  let i = 0;
  let typ: ListType | null = null;
  let kategorien: string[] = [];
  let quartier: string | null = null;
  let kreis: number | null = null;
  let zeit: ZeitFacette | null = null;
  let page = 1;

  if (i < segments.length && TYPE_SET.has(segments[i] ?? "")) {
    typ = segments[i] as ListType;
    i += 1;
  }

  if (i < segments.length && segments[i] === "kategorie") {
    i += 1;
    const raw = segments[i];
    if (raw === undefined || raw.length === 0) {
      return null;
    }
    const parts = raw.split("+");
    if (parts.some((key) => !KEY_RE.test(key) || !allowedKeys.has(key))) {
      return null;
    }
    const checked = sortedUnique(parts);
    if (checked === null) {
      return null;
    }
    kategorien = checked;
    i += 1;
  }

  if (i < segments.length && segments[i] === "kreis") {
    i += 1;
    const raw = segments[i];
    if (
      raw === undefined ||
      raw.length === 0 ||
      !/^[0-9]+$/.test(raw) ||
      (raw.length > 1 && raw.startsWith("0"))
    ) {
      return null;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isInteger(n) || !allowedKreis.has(n)) {
      return null;
    }
    kreis = n;
    i += 1;
  } else if (i < segments.length && segments[i] === "quartier") {
    i += 1;
    const slug = segments[i];
    if (slug === undefined || slug.length === 0 || !quartierSlugs.has(slug)) {
      return null;
    }
    quartier = slug;
    i += 1;
  }

  if (i < segments.length && segments[i] === "zeit") {
    i += 1;
    const facette = segments[i] as ZeitFacette | undefined;
    if (facette === undefined || !ZEIT_FACETTEN.has(facette)) {
      return null;
    }
    zeit = facette;
    i += 1;
  }

  if (i < segments.length) {
    const raw = segments[i] ?? "";
    if (!/^[0-9]+$/.test(raw) || (raw.length > 1 && raw.startsWith("0"))) {
      return null;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isInteger(n) || n < 2) {
      return null;
    }
    page = n;
    i += 1;
  }

  if (i !== segments.length) {
    return null;
  }
  if (
    typ === null &&
    kategorien.length === 0 &&
    quartier === null &&
    kreis === null &&
    zeit === null
  ) {
    return options.allowRoot
      ? { typ, kategorien, quartier, kreis, zeit, page }
      : null;
  }
  return { typ, kategorien, quartier, kreis, zeit, page };
}
