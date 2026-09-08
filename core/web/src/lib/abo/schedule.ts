import { Temporal } from "@js-temporal/polyfill";

import type { AboFrequenz } from "./types";

const ZURICH = "Europe/Zurich";

function atSeven(zdt: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return zdt.with({
    hour: 7,
    minute: 0,
    second: 0,
    millisecond: 0,
    microsecond: 0,
    nanosecond: 0,
  });
}

function nextWeeklyDue(zoned: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  const daysFromMonday = zoned.dayOfWeek - 1;
  let candidate = atSeven(zoned.subtract({ days: daysFromMonday }));
  if (Temporal.ZonedDateTime.compare(candidate, zoned) <= 0) {
    candidate = candidate.add({ weeks: 1 });
  }
  return candidate;
}

function nextMonthlyDue(zoned: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  let candidate = atSeven(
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
    frequency === "woechentlich"
      ? nextWeeklyDue(zoned)
      : nextMonthlyDue(zoned);
  return new Date(due.toInstant().epochMilliseconds);
}
