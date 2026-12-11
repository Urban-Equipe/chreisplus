/**
 * The Aktivität type strip (spec 2026-11-11 «Detailseiten B2», §4 and §8.4):
 * `Do 17.09.2026`, a range as `Do 17.09. – Sa 19.09.2026`, the time as
 * `18:00–20:00`. Wall-clock parts as written in the data. A midnight end is
 * the start of that day, so the strip shows the day before.
 */
import { rruleValue } from "../zeit/rrule-value";
import { formatWallDate, formatWallTime } from "./format";

const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const;

type WallDay = { day: string; month: string; year: string; weekday: string };

function wallDay(iso: string): WallDay | null {
  const visible = formatWallDate(iso);
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(visible);
  if (match === null) {
    return null;
  }
  const [, day, month, year] = match;
  const weekday =
    WEEKDAY_SHORT[
      new Date(
        Date.UTC(Number(year), Number(month) - 1, Number(day), 12),
      ).getUTCDay()
    ];
  return { day, month, year, weekday };
}

function sameDay(a: WallDay, b: WallDay): boolean {
  return a.day === b.day && a.month === b.month && a.year === b.year;
}

/** `2026-12-17T00:00:00+01:00` → the same clock on the previous calendar day. */
function dayBeforeMidnight(iso: string): string {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T00:00(?::00(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/u.exec(
      iso,
    );
  if (match === null) {
    return iso;
  }
  const shown = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  shown.setUTCDate(shown.getUTCDate() - 1);
  const year = String(shown.getUTCFullYear());
  const month = String(shown.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shown.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}${iso.slice(10)}`;
}

export type StripDate = {
  /** First visible date, e.g. "Do 17.09.2026" or "Do 17.09." in a range. */
  date: string;
  dateIso: string;
  /** Last day of a range, e.g. "Sa 19.09.2026". */
  endDate: string | null;
  endIso: string | null;
  /** Clock parts; either may be empty. */
  startTime: string;
  endTime: string;
};

export function stripDate(
  start: string | null,
  ende: string | null,
): StripDate | null {
  const firstIso = start ?? ende;
  if (firstIso === null) {
    return null;
  }
  const first = wallDay(firstIso);
  if (first === null) {
    return null;
  }
  const endShown = ende === null ? null : dayBeforeMidnight(ende);
  const last = start !== null && endShown !== null ? wallDay(endShown) : null;
  const isRange = last !== null && !sameDay(first, last);
  const fullFirst = `${first.weekday} ${first.day}.${first.month}.${first.year}`;
  let date = fullFirst;
  let endDate: string | null = null;
  if (isRange && last !== null) {
    date =
      first.year === last.year
        ? `${first.weekday} ${first.day}.${first.month}.`
        : fullFirst;
    endDate = `${last.weekday} ${last.day}.${last.month}.${last.year}`;
  }
  return {
    date,
    dateIso: firstIso,
    endDate,
    endIso: isRange ? endShown : null,
    startTime:
      start === null || (endShown !== ende && formatWallTime(start) === "00:00")
        ? ""
        : formatWallTime(start),
    endTime:
      ende === null || endShown !== ende ? "" : formatWallTime(ende),
  };
}

/**
 * The Wiederholung as people wrote it ("montags 10:15–11:15"). A machine
 * rule (`FREQ=…`) is in the .ics already and is not printed.
 */
export function wiederholungText(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === "" || rruleValue(trimmed) !== null) {
    return null;
  }
  return trimmed;
}
