import { slugifyQuartier } from "../export/slug";
import type { JoinedEntity } from "../types";
import { occurrences } from "../zeit/occurrences";
import { parseInstant } from "../zeit/parse-instant";
import {
  openRemainingWindow,
  remainingWindow,
  windowFor,
} from "../zeit/windows";
import { entityQuartier } from "./apply";
import type { FilterState } from "./state";

export type FilterIndexEntry = {
  t: "aktivitaet" | "ressource" | "treffpunkt";
  k: string[];
  q: string;
  /** ISO end of the last occurrence still relevant for cutPast (Aktivitäten only). */
  e?: string;
  /** Aktivität start (needed with `w` / zeit facets). */
  s?: string;
  /** Aktivität ende of the series anchor. */
  n?: string;
  /** RRULE when the Aktivität repeats. */
  w?: string;
};

function categoryKeys(entity: JoinedEntity): string[] {
  const raw = entity.kategorien;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((k): k is string => typeof k === "string");
}

function matchesKategorien(
  keysOnEntity: readonly string[],
  keys: readonly string[],
): boolean {
  if (keys.length === 0) {
    return true;
  }
  if (keysOnEntity.length === 0) {
    return false;
  }
  const set = new Set(keysOnEntity);
  return keys.some((key) => set.has(key));
}

function aktivitaetStub(entry: FilterIndexEntry): JoinedEntity {
  const entity: JoinedEntity = {
    id: "_",
    external_id: "_",
    source: "_",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "aktivitaet",
  };
  if (entry.s !== undefined) {
    entity.start = entry.s;
  }
  if (entry.n !== undefined) {
    entity.ende = entry.n;
  }
  if (entry.w !== undefined) {
    entity.wiederholung = entry.w;
  }
  return entity;
}

function lastRelevantEndIso(
  entity: JoinedEntity,
  now: Date,
): string | undefined {
  const occs = occurrences(entity, openRemainingWindow(now));
  if (occs.length === 0) {
    return undefined;
  }
  let maxEnd: Date | null = null;
  for (const occ of occs) {
    const end = occ.ende ?? occ.start;
    if (maxEnd === null || end.getTime() > maxEnd.getTime()) {
      maxEnd = end;
    }
  }
  return maxEnd === null ? undefined : maxEnd.toISOString();
}

function entryMatches(
  entry: FilterIndexEntry,
  state: FilterState,
  now: Date,
  kreisSlugs: Set<string> | null,
): boolean {
  const mount = "karte" as const;
  const skipZeit = state.typ === "treffpunkt";
  const cal = skipZeit ? null : windowFor({ zeit: state.zeit, mount, now });
  const window = cal === null ? null : remainingWindow(cal, now);
  const timeWindowEmpty = cal !== null && window === null;
  const remainingOpen = cal === null ? openRemainingWindow(now) : null;

  if (timeWindowEmpty) {
    return false;
  }

  if (window !== null) {
    if (entry.t !== "aktivitaet") {
      return false;
    }
    if (occurrences(aktivitaetStub(entry), window).length === 0) {
      return false;
    }
  }

  if (state.typ !== null && entry.t !== state.typ) {
    return false;
  }
  if (!matchesKategorien(entry.k, state.kategorien)) {
    return false;
  }
  if (state.quartier !== null && entry.q !== state.quartier) {
    return false;
  }
  if (kreisSlugs !== null && !kreisSlugs.has(entry.q)) {
    return false;
  }
  if (remainingOpen !== null && entry.t === "aktivitaet") {
    if (entry.s !== undefined) {
      if (occurrences(aktivitaetStub(entry), remainingOpen).length === 0) {
        return false;
      }
    }
  }

  return true;
}

export function countMatches(
  index: readonly FilterIndexEntry[],
  state: FilterState,
  nowIso: string,
  quartiere: readonly { slug: string; kreis: number | null }[],
): number {
  const now = parseInstant(nowIso) ?? new Date(nowIso);

  let kreisSlugs: Set<string> | null = null;
  if (state.kreis !== null) {
    kreisSlugs = new Set(
      quartiere.filter((q) => q.kreis === state.kreis).map((q) => q.slug),
    );
  }

  let count = 0;
  for (const entry of index) {
    if (entryMatches(entry, state, now, kreisSlugs)) {
      count += 1;
    }
  }
  return count;
}

export function buildFilterIndex(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  now: Date,
): FilterIndexEntry[] {
  const out: FilterIndexEntry[] = [];
  for (const entity of entities) {
    if (entity.entitaet === "organisation") {
      continue;
    }
    const name = entityQuartier(entity, byId);
    if (name === null) {
      continue;
    }
    const q = slugifyQuartier(name);
    if (q.length === 0) {
      continue;
    }
    const t = entity.entitaet;
    if (t !== "aktivitaet" && t !== "ressource" && t !== "treffpunkt") {
      continue;
    }

    const entry: FilterIndexEntry = {
      t,
      k: categoryKeys(entity),
      q,
    };

    if (t === "aktivitaet") {
      if (typeof entity.start === "string") {
        entry.s = entity.start;
      }
      if (typeof entity.ende === "string") {
        entry.n = entity.ende;
      }
      if (typeof entity.wiederholung === "string") {
        entry.w = entity.wiederholung;
      }
      const end = lastRelevantEndIso(entity, now);
      if (end !== undefined) {
        entry.e = end;
      }
    }

    out.push(entry);
  }
  return out;
}

export function serializeFilterIndex(
  entries: readonly FilterIndexEntry[],
): string {
  return JSON.stringify(entries);
}
