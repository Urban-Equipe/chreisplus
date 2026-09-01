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
