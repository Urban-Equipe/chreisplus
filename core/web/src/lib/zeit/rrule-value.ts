/**
 * The RRULE contract shared by the agenda expansion and the ICS export: a `wiederholung` counts
 * as a machine rule only when it is an `RRULE:` line or a bare `FREQ=` value. Everything else
 * (German display text such as "montags 10:15–11:15") yields no rule.
 */
export function rruleValue(value: unknown): string | null {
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
