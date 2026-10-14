import { parseFilterPath } from "../filter/parse";
import type { FilterState } from "../filter/state";
import { agendaFilterPath } from "./paths";
import {
  agendaZeitLocation,
  clampAgendaVon,
  isAgendaYmd,
  withWocheHash,
} from "./week";

export function peelAgendaVon(
  segments: string[],
): { rest: string[]; von: string | null } | null {
  const i = segments.indexOf("von");
  if (i === -1) {
    return { rest: segments, von: null };
  }
  const raw = segments[i + 1];
  if (raw === undefined || !isAgendaYmd(raw)) {
    return null;
  }
  return {
    rest: [...segments.slice(0, i), ...segments.slice(i + 2)],
    von: raw,
  };
}

export type AgendaPageDecision =
  | { kind: "not-found" }
  | { kind: "redirect"; location: string }
  | { kind: "ok"; state: FilterState; von: string | null };

export function decideAgendaPage(args: {
  segments: string[];
  searchVon: string | null;
  allowedKeys: Set<string>;
  quartierSlugs: Set<string>;
  allowedKreis: Set<number>;
  now: Date;
  base: string;
}): AgendaPageDecision {
  const peeled = peelAgendaVon(args.segments);
  if (peeled === null) {
    return { kind: "not-found" };
  }
  const state = parseFilterPath(
    peeled.rest,
    args.allowedKeys,
    args.quartierSlugs,
    args.allowedKreis,
    { allowRoot: true },
  );
  if (state === null || state.page !== 1) {
    return { kind: "not-found" };
  }

  if (args.searchVon !== null) {
    if (!isAgendaYmd(args.searchVon)) {
      return { kind: "not-found" };
    }
    return {
      kind: "redirect",
      location: withWocheHash(
        agendaFilterPath(
          state,
          args.base,
          clampAgendaVon(args.searchVon, args.now),
        ),
      ),
    };
  }

  if (state.zeit !== null) {
    const location = agendaZeitLocation(state, args.now, args.base);
    if (location === null) {
      return { kind: "not-found" };
    }
    return { kind: "redirect", location };
  }

  const von = clampAgendaVon(peeled.von, args.now);
  if (von !== peeled.von) {
    return {
      kind: "redirect",
      location: agendaFilterPath(state, args.base, von),
    };
  }
  return { kind: "ok", state, von };
}
