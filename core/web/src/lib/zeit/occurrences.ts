import rrule from "rrule";

import type { JoinedEntity } from "../types";
import { intervalsOverlap } from "./overlap";
import { parseInstant } from "./parse-instant";
import { rruleValue } from "./rrule-value";
import type { TimeWindow } from "./windows";
import {
  floatingFromInstant,
  instantFromFloating,
  zurichMidnight,
} from "./zurich";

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

const DAY_MS = 86_400_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function calendarDay(year: number, month: number, day: number): Date | null {
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return zurichMidnight(year, month, day);
}

function shiftDay(year: number, month: number, day: number, delta: number) {
  const shifted = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** An all-day start (`YYYY-MM-DD`) covers that Zurich day, end exclusive.
 * A date-only `ende` is the exclusive last day, the way ICS stores DTEND. */
function dateOnlyOccurrence(
  start: string,
  ende: unknown,
): { start: Date; ende: Date } | null {
  const match = DATE_ONLY.exec(start);
  if (match === null) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const startInstant = calendarDay(year, month, day);
  if (startInstant === null) {
    return null;
  }
  const endMatch = typeof ende === "string" ? DATE_ONLY.exec(ende) : null;
  const endYmd =
    endMatch === null
      ? shiftDay(year, month, day, 1)
      : {
          year: Number(endMatch[1]),
          month: Number(endMatch[2]),
          day: Number(endMatch[3]),
        };
  let endInstant = calendarDay(endYmd.year, endYmd.month, endYmd.day);
  if (endInstant === null || endInstant.getTime() <= startInstant.getTime()) {
    const next = shiftDay(year, month, day, 1);
    endInstant = calendarDay(next.year, next.month, next.day);
  }
  if (endInstant === null) {
    return null;
  }
  return { start: startInstant, ende: endInstant };
}

/** The repeat shape of an Aktivität: a machine rule plus the first occurrence's end. */
export type SeriesShape = {
  rule: string;
  /** End of the first occurrence; null when the entity has no end. */
  firstEnde: Date | null;
  /** True when the rule is read from a multi-day span, not from `wiederholung`. */
  implied: boolean;
};

/**
 * A span over several Zurich days whose end clock lies after its start clock reads as daily
 * hours: "25.11. 08:00 – 10.12. 17:00" means 08:00–17:00 on each of those days, not one block
 * that stays open through every night. Sources hand us exhibitions, Klimapunkte and markets
 * this way. An all-day span (00:00 start) and an overnight shape (end clock at or before the
 * start clock, such as a Fr 18:00 – So 16:00 camp) stay one block.
 */
export function impliedDailySeries(
  start: Date,
  ende: Date | null,
): { rule: string; firstEnde: Date } | null {
  if (ende === null) return null;
  const floatingStart = floatingFromInstant(start).getTime();
  const floatingEnde = floatingFromInstant(ende).getTime();
  const startDay = Math.floor(floatingStart / DAY_MS);
  const endDay = Math.floor(floatingEnde / DAY_MS);
  if (endDay <= startDay) return null;
  const startClock = floatingStart - startDay * DAY_MS;
  const endClock = floatingEnde - endDay * DAY_MS;
  if (startClock === 0 || endClock <= startClock) return null;
  return {
    rule: `FREQ=DAILY;COUNT=${endDay - startDay + 1}`,
    firstEnde: instantFromFloating(new Date(startDay * DAY_MS + endClock)),
  };
}

function endAfterCalendarDays(start: Date, days: number): Date {
  const wall = new Date(floatingFromInstant(start).getTime() + days * DAY_MS);
  return zurichMidnight(
    wall.getUTCFullYear(),
    wall.getUTCMonth() + 1,
    wall.getUTCDate(),
  );
}

function expandRule(
  start: Date,
  duration: number | null,
  rule: string,
  window: TimeWindow,
  calendarDays?: number,
): Occurrence[] {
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
            calendarDays !== undefined
              ? endAfterCalendarDays(occurrenceStart, calendarDays)
              : duration === null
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

/** The series an Aktivität repeats as, or null for a one-off. */
export function seriesShape(entity: JoinedEntity): SeriesShape | null {
  if (entity.entitaet !== "aktivitaet") return null;
  const start = parseInstant(entity.start);
  if (start === null) return null;
  const ende = parseInstant(entity.ende);
  const rule = rruleValue(entity.wiederholung);
  if (rule !== null) return { rule, firstEnde: ende, implied: false };
  const daily = impliedDailySeries(start, ende);
  return daily === null ? null : { ...daily, implied: true };
}

export function occurrences(
  entity: JoinedEntity,
  window: TimeWindow,
): Occurrence[] {
  if (entity.entitaet !== "aktivitaet") {
    return [];
  }

  if (typeof entity.start === "string") {
    const allDay = dateOnlyOccurrence(entity.start, entity.ende);
    if (allDay !== null) {
      const rule = rruleValue(entity.wiederholung);
      if (rule === null) {
        return intervalsOverlap(allDay.start, allDay.ende, window)
          ? [allDay]
          : [];
      }
      const dayCount = Math.round(
        (floatingFromInstant(allDay.ende).getTime() -
          floatingFromInstant(allDay.start).getTime()) /
          DAY_MS,
      );
      return expandRule(
        allDay.start,
        dayCount * DAY_MS,
        rule,
        window,
        dayCount,
      );
    }
  }

  const start = parseInstant(entity.start);
  if (start === null) {
    return [];
  }

  const ende = parseInstant(entity.ende);
  const shape = seriesShape(entity);
  if (shape === null) {
    return intervalsOverlap(start, ende, window) ? [{ start, ende }] : [];
  }
  const duration =
    shape.firstEnde === null
      ? null
      : shape.firstEnde.getTime() - start.getTime();
  return expandRule(start, duration, shape.rule, window);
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
 * expands it. Null for a one-off, an unreadable rule, and daily hours read from a multi-day
 * span: search shows those as their date range, not as a regular series.
 */
export function seriesEnd(entity: JoinedEntity): SeriesEnd | null {
  if (typeof entity.start === "string" && DATE_ONLY.test(entity.start)) {
    const allDay = dateOnlyOccurrence(entity.start, entity.ende);
    const rule = rruleValue(entity.wiederholung);
    if (allDay === null || rule === null) return null;
    const dayCount = Math.round(
      (floatingFromInstant(allDay.ende).getTime() -
        floatingFromInstant(allDay.start).getTime()) /
        DAY_MS,
    );
    try {
      const set = rrulestr(rule, {
        dtstart: floatingFromInstant(allDay.start),
      });
      if (set.options.count == null && set.options.until == null) {
        return { lastDay: null };
      }
      const last = set.all().at(-1) ?? floatingFromInstant(allDay.start);
      return {
        lastDay: floatingDay(
          new Date(last.getTime() + (dayCount - 1) * DAY_MS),
        ),
      };
    } catch {
      return null;
    }
  }
  const shape = seriesShape(entity);
  const start = parseInstant(entity.start);
  if (shape === null || shape.implied || start === null) return null;
  const duration =
    shape.firstEnde === null ? 0 : shape.firstEnde.getTime() - start.getTime();
  try {
    const set = rrulestr(shape.rule, { dtstart: floatingFromInstant(start) });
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
