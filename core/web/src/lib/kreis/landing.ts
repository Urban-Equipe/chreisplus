import { slugOf } from "../detail/accessors";
import type { QuartierDef } from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";
import { type AgendaRow, agendaRows, partitionAgendaRows } from "../zeit/rows";
import { remainingWindow, windowFor } from "../zeit/windows";

const ZURICH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function zurichDayKey(instant: Date): string {
  return ZURICH_DAY.format(instant);
}

export type KreisActivityGroups = {
  todayKey: string;
  today: AgendaRow[];
  laterDays: { dayKey: string; rows: AgendaRow[] }[];
};

function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function parseKreisKnr(
  segment: string | undefined,
  allowed: ReadonlySet<number>,
): number | null {
  if (segment === undefined || !/^[0-9]+$/.test(segment)) {
    return null;
  }
  if (segment.length > 1 && segment.startsWith("0")) {
    return null;
  }
  const n = Number(segment);
  if (!allowed.has(n)) {
    return null;
  }
  return n;
}

export function kreisLandingPath(knr: number, base: string): string {
  return `${prefix(base)}de/kreis/${knr}/`;
}

export function treffpunktSampleRank(
  buildInstant: Date,
  knr: number,
  slug: string,
): number {
  const text = `${buildInstant.toISOString()}\n${knr}\n${slug}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function placeState(knr: number): FilterState {
  return {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function selectKreisPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  const hits = applyFilter(input.entities, placeState(input.knr), input.byId, {
    mount: "liste",
    now: input.now,
    quartiere: input.quartiere,
  });
  return [...hits]
    .sort((left, right) => {
      const diff =
        treffpunktSampleRank(input.buildInstant, input.knr, slugOf(left)) -
        treffpunktSampleRank(input.buildInstant, input.knr, slugOf(right));
      if (diff !== 0) {
        return diff;
      }
      return slugOf(left).localeCompare(slugOf(right));
    })
    .slice(0, 6);
}

function activityState(knr: number): FilterState {
  return {
    typ: "aktivitaet",
    kategorien: [],
    quartier: null,
    kreis: knr,
    zeit: null,
    page: 1,
  };
}

export function selectKreisActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
}): KreisActivityGroups {
  const filtered = applyFilter(
    input.entities,
    activityState(input.knr),
    input.byId,
    {
      mount: "agenda",
      now: input.now,
      cutPast: false,
      quartiere: input.quartiere,
    },
  );
  const cal = windowFor({ zeit: null, mount: "agenda", now: input.now });
  if (cal === null) {
    throw new Error("Agenda window required");
  }
  const remaining = remainingWindow(cal, input.now);
  const rows = partitionAgendaRows(
    agendaRows(filtered, cal),
    remaining,
    input.now,
    cal,
  ).remaining;
  const todayKey = zurichDayKey(input.now);
  const todayCount = rows.filter((row) => row.dayKey === todayKey).length;
  const take = Math.max(todayCount, Math.min(9, rows.length));
  const shown = rows.slice(0, take);
  const today = shown.filter((row) => row.dayKey === todayKey);
  const later = new Map<string, AgendaRow[]>();
  for (const row of shown) {
    if (row.dayKey === todayKey) {
      continue;
    }
    const group = later.get(row.dayKey);
    if (group === undefined) {
      later.set(row.dayKey, [row]);
    } else {
      group.push(row);
    }
  }
  return {
    todayKey,
    today,
    laterDays: [...later].map(([dayKey, dayRows]) => ({
      dayKey,
      rows: dayRows,
    })),
  };
}
