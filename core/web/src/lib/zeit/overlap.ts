import type { TimeWindow } from "./windows";

export function intervalsOverlap(
  aStart: Date,
  aEndExclusiveOrNull: Date | null,
  window: TimeWindow,
): boolean {
  if (aEndExclusiveOrNull === null) {
    return aStart >= window.start && aStart < window.end;
  }

  return aStart < window.end && aEndExclusiveOrNull > window.start;
}

export function isPastOccurrence(
  occ: { start: Date; ende: Date | null },
  now: Date,
): boolean {
  if (occ.ende !== null) {
    return occ.ende.getTime() <= now.getTime();
  }
  return occ.start.getTime() < now.getTime();
}
