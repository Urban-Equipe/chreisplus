/** ISO 8601 datetime with explicit offset (Z or ±HH:MM). Rejects naive and date-only. */
export const ISO_DATETIME_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseInstant(value: unknown): Date | null {
  if (typeof value !== "string" || !ISO_DATETIME_WITH_OFFSET.test(value)) {
    return null;
  }

  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant;
}
