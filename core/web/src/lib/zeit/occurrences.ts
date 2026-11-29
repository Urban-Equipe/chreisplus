import rrule from "rrule";

import type { JoinedEntity } from "../types";
import { intervalsOverlap } from "./overlap";
import { parseInstant } from "./parse-instant";
import { rruleValue } from "./rrule-value";
import type { TimeWindow } from "./windows";
import { floatingFromInstant, instantFromFloating } from "./zurich";

const { rrulestr } = rrule;

/**
 * `rrule` v2 repeats the UTC wall clock of its `dtstart`, so expanding real instants drifts by an
 * hour across a DST boundary. We therefore expand in floating Zurich wall clock (see `zurich.ts`)
 * and resolve each result back to a real instant, which keeps a weekly 18:00 series at 18:00 in
 * both CEST and CET — the same guarantee the ICS export gives via `DTSTART;TZID=Europe/Zurich`.
 */

/** Slack for the widened `between` lower bound: a wall-clock span can exceed the real duration
 * by one hour when the occurrence crosses a DST boundary. `intervalsOverlap` drops the extras. */
const DST_SLACK_MS = 3_600_000;

export type Occurrence = {
  start: Date;
  ende: Date | null;
};

export function occurrences(
  entity: JoinedEntity,
  window: TimeWindow,
): Occurrence[] {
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
    const floatingWindowEnd = floatingFromInstant(window.end);
    // `between` matches occurrence *starts* only, so reach back by the duration to keep
    // multi-day and overnight series that merely overlap the window (spec §3.6).
    const floatingLowerBound = new Date(
      floatingFromInstant(window.start).getTime() -
        (duration ?? 0) -
        DST_SLACK_MS,
    );

    return rrulestr(rule, { dtstart: floatingFromInstant(start) })
      .between(floatingLowerBound, floatingWindowEnd, true)
      .map((floating) => {
        const occurrenceStart = instantFromFloating(floating);
        return {
          start: occurrenceStart,
          ende:
            duration === null
              ? null
              : new Date(occurrenceStart.getTime() + duration),
        };
      })
      .filter((occurrence) =>
        intervalsOverlap(occurrence.start, occurrence.ende, window),
      );
  } catch {
    return [];
  }
}

/** How an RRULE series ends, as a Zurich calendar day. */
export type SeriesEnd = {
  /** `YYYY-MM-DD` of the last occurrence's end, or null when the rule never ends. */
  lastDay: string | null;
};

function floatingDay(floating: Date): string {
  return floating.toISOString().slice(0, 10);
}

/**
 * The last day of a machine-rule series (`COUNT` or `UNTIL`), expanded the way the agenda
 * expands it. Null when the entity is no RRULE series or the rule cannot be read.
 */
export function seriesEnd(entity: JoinedEntity): SeriesEnd | null {
  if (entity.entitaet !== "aktivitaet") return null;
  const rule = rruleValue(entity.wiederholung);
  const start = parseInstant(entity.start);
  if (rule === null || start === null) return null;
  const ende = parseInstant(entity.ende);
  const duration = ende === null ? 0 : ende.getTime() - start.getTime();
  try {
    const set = rrulestr(rule, { dtstart: floatingFromInstant(start) });
    if (set.options.count == null && set.options.until == null) {
      return { lastDay: null };
    }
    const all = set.all();
    const last = all.at(-1) ?? floatingFromInstant(start);
    // Floating dates carry the Zurich wall clock in their UTC fields.
    return { lastDay: floatingDay(new Date(last.getTime() + duration)) };
  } catch {
    return null;
  }
}
