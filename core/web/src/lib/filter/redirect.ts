import { Temporal } from "@js-temporal/polyfill";

import { agendaFilterPath } from "../agenda/paths";
import { todayDayKey } from "../agenda/week";
import { karteFilterPath } from "../karte/paths";
import { LIST_TYPES, type ListType } from "../liste/constants";
import { filterPagePath } from "./paths";
import type { FilterState, ZeitFacette } from "./state";

const TYPE_SET = new Set<string>(LIST_TYPES);
const ZEIT = new Set<ZeitFacette>(["heute", "wochenende", "woche"]);
const VON_CHOICE = new Set(["heute", "morgen", "wochenende"]);

export type FilterRedirectContext = {
  base: string;
  now: Date;
  allowedKeys: ReadonlySet<string>;
  quartierSlugs: ReadonlySet<string>;
  allowedKreis: ReadonlySet<number>;
};

function weekendKey(todayIso: string): string {
  const today = Temporal.PlainDate.from(todayIso);
  if (today.dayOfWeek === 6 || today.dayOfWeek === 7) {
    return todayIso;
  }
  let next = today.add({ days: 1 });
  while (next.dayOfWeek !== 6) {
    next = next.add({ days: 1 });
  }
  return next.toString();
}

function parseDay(raw: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return null;
  }
  try {
    const day = Temporal.PlainDate.from(raw);
    return day.toString() === raw ? raw : null;
  } catch {
    return null;
  }
}

export function agendaVonChoice(
  von: string | null,
  todayIso: string,
): { choice: "heute" | "morgen" | "wochenende" | "datum"; datum: string } {
  const tomorrow = Temporal.PlainDate.from(todayIso)
    .add({ days: 1 })
    .toString();
  const weekend = weekendKey(todayIso);
  if (von === null || von.length === 0 || von <= todayIso) {
    return { choice: "heute", datum: "" };
  }
  if (von === tomorrow) {
    return { choice: "morgen", datum: "" };
  }
  if (von === weekend) {
    return { choice: "wochenende", datum: "" };
  }
  return { choice: "datum", datum: von };
}

/** Radio `von` wins. `datum` is the custom day only when that radio is absent or empty. */
export function resolveAgendaVon(
  vonRaw: string | null,
  datumRaw: string | null,
  now: Date,
): string | null {
  const today = todayDayKey(now);
  const choice = vonRaw !== null && VON_CHOICE.has(vonRaw) ? vonRaw : null;
  let day: string | null = null;
  if (choice === "heute") {
    day = today;
  } else if (choice === "morgen") {
    day = Temporal.PlainDate.from(today).add({ days: 1 }).toString();
  } else if (choice === "wochenende") {
    day = weekendKey(today);
  } else if (datumRaw !== null && datumRaw.length > 0) {
    day = parseDay(datumRaw);
  }
  if (day === null || day <= today) {
    return null;
  }
  return day;
}

function parseOrt(
  raw: string | null,
  quartierSlugs: ReadonlySet<string>,
  allowedKreis: ReadonlySet<number>,
): { kreis: number | null; quartier: string | null } {
  if (raw === null || raw.length === 0 || raw === "stadt") {
    return { kreis: null, quartier: null };
  }
  const kreisMatch = /^kreis-([0-9]+)$/.exec(raw);
  if (kreisMatch !== null) {
    const n = Number.parseInt(kreisMatch[1] ?? "", 10);
    if (Number.isInteger(n) && allowedKreis.has(n)) {
      return { kreis: n, quartier: null };
    }
    return { kreis: null, quartier: null };
  }
  if (raw.startsWith("quartier-")) {
    const slug = raw.slice("quartier-".length);
    if (quartierSlugs.has(slug)) {
      return { kreis: null, quartier: slug };
    }
  }
  return { kreis: null, quartier: null };
}

function parseTyp(raw: string | null): ListType | null {
  if (raw !== null && TYPE_SET.has(raw)) {
    return raw as ListType;
  }
  return null;
}

function parseKategorien(
  values: string[],
  allowedKeys: ReadonlySet<string>,
): string[] {
  const kept = new Set<string>();
  for (const value of values) {
    if (/^[a-z0-9_-]+$/.test(value) && allowedKeys.has(value)) {
      kept.add(value);
    }
  }
  return [...kept].sort((a, b) => a.localeCompare(b));
}

function parseZeit(raw: string | null | undefined): ZeitFacette | null {
  if (raw != null && ZEIT.has(raw as ZeitFacette)) {
    return raw as ZeitFacette;
  }
  return null;
}

/** Where the Filter-Blatt was opened; `ressourcen` filters by Ort only. */
export type FilterQueryMount = "karte" | "agenda" | "ressourcen";

/** The path a Filter-Blatt submission goes to. */
export function filterQueryPath(
  query: { mount: FilterQueryMount; state: FilterState; von: string | null },
  base: string,
): string {
  if (query.mount === "agenda") {
    return agendaFilterPath(query.state, base, query.von);
  }
  if (query.mount === "ressourcen") {
    return filterPagePath(query.state, base);
  }
  return karteFilterPath(query.state, base);
}

export function readFilterQuery(
  params: URLSearchParams,
  ctx: FilterRedirectContext,
): { mount: FilterQueryMount; state: FilterState; von: string | null } {
  const rawMount = params.get("mount");
  const mount: FilterQueryMount =
    rawMount === "agenda" || rawMount === "ressourcen" ? rawMount : "karte";
  const place = parseOrt(
    params.get("ort"),
    ctx.quartierSlugs,
    ctx.allowedKreis,
  );
  const state: FilterState = {
    typ: mount === "ressourcen" ? "ressource" : parseTyp(params.get("typ")),
    kategorien:
      mount === "ressourcen"
        ? []
        : parseKategorien(params.getAll("kategorie"), ctx.allowedKeys),
    quartier: place.quartier,
    kreis: place.kreis,
    zeit: mount === "karte" ? parseZeit(params.get("zeit")) : null,
    page: 1,
  };
  const von =
    mount === "agenda"
      ? resolveAgendaVon(params.get("von"), params.get("datum"), ctx.now)
      : null;
  return { mount, state, von };
}

export function filterRedirectLocation(
  params: URLSearchParams,
  ctx: FilterRedirectContext,
): string {
  return filterQueryPath(readFilterQuery(params, ctx), ctx.base);
}
