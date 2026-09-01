import rrule from "rrule";

import type { JoinedEntity } from "../types";
import { intervalsOverlap } from "./overlap";
import { parseInstant } from "./parse-instant";
import type { TimeWindow } from "./windows";

const { rrulestr } = rrule;

export type Occurrence = {
  start: Date;
  ende: Date | null;
};

function rruleValue(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.startsWith("RRULE:")) {
    return trimmed.slice("RRULE:".length);
  }
  if (trimmed.startsWith("FREQ=")) {
    return trimmed;
  }
  return null;
}

export function occurrences(entity: JoinedEntity, window: TimeWindow): Occurrence[] {
  if (entity.entitaet !== "aktivitaet") {
    return [];
  }

  const start = parseInstant(entity.start);
  if (start === null) {
    return [];
  }

  const ende = parseInstant(entity.ende);
  const duration = ende === null ? null : ende.getTime() - start.getTime();

  if (typeof entity.wiederholung !== "string") {
    return intervalsOverlap(start, ende, window) ? [{ start, ende }] : [];
  }

  const rule = rruleValue(entity.wiederholung);
  if (rule === null) {
    return intervalsOverlap(start, ende, window) ? [{ start, ende }] : [];
  }

  try {
    return rrulestr(rule, { dtstart: start })
      .between(window.start, window.end, true)
      .filter((occurrenceStart) => occurrenceStart < window.end)
      .map((occurrenceStart) => ({
        start: occurrenceStart,
        ende: duration === null ? null : new Date(occurrenceStart.getTime() + duration),
      }));
  } catch {
    return [];
  }
}
