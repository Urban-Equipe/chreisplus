import { Temporal } from "@js-temporal/polyfill";

import type { AboFrequenz } from "./types";

const ZURICH = "Europe/Zurich";

// Digests are due from the start of their day (00:00 Zurich), not at a
// clock time on it. The daily batch runs once, after the 03:00 UTC harvest
// (04:00/05:00 Zurich); a due time later than that, like the former 07:00,
// is missed by that day's run and the digest goes out a day late.
function atStartOfDay(zdt: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return zdt.with({
    hour: 0,
    minute: 0,
    second: 0,
    millisecond: 0,
    microsecond: 0,
    nanosecond: 0,
  });
}

function nextWeeklyDue(zoned: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  const daysFromMonday = zoned.dayOfWeek - 1;
  let candidate = atStartOfDay(zoned.subtract({ days: daysFromMonday }));
  if (Temporal.ZonedDateTime.compare(candidate, zoned) <= 0) {
    candidate = candidate.add({ weeks: 1 });
  }
  return candidate;
}

function nextMonthlyDue(zoned: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  let candidate = atStartOfDay(
    zoned.with({
      day: 1,
    }),
  );
  if (Temporal.ZonedDateTime.compare(candidate, zoned) <= 0) {
    candidate = candidate.add({ months: 1 });
  }
  return candidate;
}

export function nextDueAfter(now: Date, frequency: AboFrequenz): Date {
  const zoned = Temporal.Instant.from(now.toISOString()).toZonedDateTimeISO(
    ZURICH,
  );
  const due =
    frequency === "woechentlich" ? nextWeeklyDue(zoned) : nextMonthlyDue(zoned);
  return new Date(due.toInstant().epochMilliseconds);
}
