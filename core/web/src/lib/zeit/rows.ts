import { slugOf } from "../detail/accessors";
import type { JoinedEntity } from "../types";
import { type Occurrence, occurrences } from "./occurrences";
import { intervalsOverlap, isPastOccurrence } from "./overlap";
import type { TimeWindow } from "./windows";
import { getZurichParts, zurichMidnight } from "./zurich";

const ZURICH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type AgendaRow = {
  entity: JoinedEntity;
  occurrence: Occurrence;
  dayKey: string;
};

function dayKey(instant: Date): string {
  return ZURICH_DAY.format(instant);
}

/** Zurich midnight of a `YYYY-MM-DD` dayKey, for day headings (not occurrence.start). */
export function dayHeadingInstant(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return zurichMidnight(year, month, day);
}

export function agendaRows(
  entities: JoinedEntity[],
  window: TimeWindow,
): AgendaRow[] {
  const drafts: {
    entity: JoinedEntity;
    occurrence: Occurrence;
    occurrenceIndex: number;
  }[] = [];

  for (const entity of entities) {
    const list = occurrences(entity, window);
    list.forEach((occurrence, occurrenceIndex) => {
      if (!intervalsOverlap(occurrence.start, occurrence.ende, window)) {
        return;
      }

      drafts.push({ entity, occurrence, occurrenceIndex });
    });
  }

  drafts.sort((a, b) => {
    const startDiff =
      a.occurrence.start.getTime() - b.occurrence.start.getTime();
    if (startDiff !== 0) {
      return startDiff;
    }

    const slugDiff = slugOf(a.entity).localeCompare(slugOf(b.entity));
    if (slugDiff !== 0) {
      return slugDiff;
    }

    return a.occurrenceIndex - b.occurrenceIndex;
  });

  return drafts.map(({ entity, occurrence }) => ({
    entity,
    occurrence,
    dayKey: dayKey(occurrence.start),
  }));
}

export function agendaDayGroups(rows: AgendaRow[]): [string, AgendaRow[]][] {
  const groups = new Map<string, AgendaRow[]>();
  for (const row of rows) {
    const group = groups.get(row.dayKey);
    if (group === undefined) {
      groups.set(row.dayKey, [row]);
    } else {
      group.push(row);
    }
  }
  return [...groups];
}

function clipDay(row: AgendaRow, floor: Date): AgendaRow {
  const key = dayKey(floor);
  if (row.dayKey >= key) {
    return row;
  }
  return { ...row, dayKey: key };
}

/** Seconds since Zurich midnight. Day grouping already fixes the date, so a span or series
 * that started on an earlier day sorts by this clock, not by the original instant. */
function zurichStartSeconds(instant: Date): number {
  const parts = getZurichParts(instant);
  return parts.hour * 3600 + parts.minute * 60 + parts.second;
}

function compareAgendaRows(a: AgendaRow, b: AgendaRow): number {
  if (a.dayKey !== b.dayKey) {
    return a.dayKey < b.dayKey ? -1 : 1;
  }

  const clock =
    zurichStartSeconds(a.occurrence.start) -
    zurichStartSeconds(b.occurrence.start);
  if (clock !== 0) {
    return clock;
  }

  const absolute = a.occurrence.start.getTime() - b.occurrence.start.getTime();
  if (absolute !== 0) {
    return absolute;
  }

  return slugOf(a.entity).localeCompare(slugOf(b.entity));
}

export function partitionAgendaRows(
  rows: AgendaRow[],
  remaining: TimeWindow | null,
  now: Date,
  cal: TimeWindow,
): { remaining: AgendaRow[]; past: AgendaRow[] } {
  const remainingRows: AgendaRow[] = [];
  const pastRows: AgendaRow[] = [];
  for (const row of rows) {
    if (
      remaining !== null &&
      intervalsOverlap(row.occurrence.start, row.occurrence.ende, remaining)
    ) {
      remainingRows.push(clipDay(row, remaining.start));
    } else if (isPastOccurrence(row.occurrence, now)) {
      pastRows.push(clipDay(row, cal.start));
    }
  }
  remainingRows.sort(compareAgendaRows);
  pastRows.sort(compareAgendaRows);
  return { remaining: remainingRows, past: pastRows };
}
