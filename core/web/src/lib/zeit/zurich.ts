export const ZURICH = "Europe/Zurich";

const zurichPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: ZURICH,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
});

export type ZurichParts = {
  year: number;
  month: number;
  day: number;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
};

export function getZurichParts(instant: Date): ZurichParts {
  const parts = zurichPartsFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: get("weekday"),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
  };
}

/**
 * A "floating" Date carries the Zurich wall clock in its **UTC** components. It is not a real
 * instant: it exists so that libraries which repeat a UTC wall clock (`rrule` v2) repeat the
 * Zurich wall clock instead. Always convert back with `instantFromFloating` before use.
 */
export function floatingFromInstant(instant: Date): Date {
  const { year, month, day, hour, minute, second } = getZurichParts(instant);
  return new Date(
    Date.UTC(
      year,
      month - 1,
      day,
      hour,
      minute,
      second,
      instant.getUTCMilliseconds(),
    ),
  );
}

function zurichOffsetMs(instant: Date): number {
  return floatingFromInstant(instant).getTime() - instant.getTime();
}

/**
 * Resolves a Zurich wall clock (carried as UTC components) back to a real instant. Converges in
 * at most two steps because the offset only depends on the instant, not on the wall clock. For
 * the hour that does not exist on spring-forward the result is the following real instant; for
 * the hour that occurs twice on fall-back the earlier (CEST) instant wins.
 */
export function instantFromFloating(floating: Date): Date {
  const target = floating.getTime();
  let instant = new Date(target - zurichOffsetMs(floating));

  for (let i = 0; i < 4; i++) {
    const next = new Date(target - zurichOffsetMs(instant));
    if (next.getTime() === instant.getTime()) {
      return instant;
    }
    instant = next;
  }

  return instant;
}

/** The real instant of 00:00:00 Zurich wall clock on the given calendar day. */
export function zurichMidnight(year: number, month: number, day: number): Date {
  return instantFromFloating(new Date(Date.UTC(year, month - 1, day, 0, 0, 0)));
}
