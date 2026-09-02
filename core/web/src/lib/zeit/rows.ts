import { slugOf } from "../detail/accessors";
import type { JoinedEntity } from "../types";
import { type Occurrence, occurrences } from "./occurrences";
import { intervalsOverlap } from "./overlap";
import type { TimeWindow } from "./windows";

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
