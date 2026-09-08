/** PocketBase 0.40.2 datetime filter literals use a space, not RFC3339 `T`. */
export function formatPbDateTime(instant: Date): string {
  if (!Number.isFinite(instant.getTime())) {
    throw new Error("Invalid instant");
  }
  return instant.toISOString().replace("T", " ");
}

const PB_STORED_INSTANT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function parseStoredInstant(
  value: string | null | undefined,
): Date | null {
  if (value == null || value === "") {
    return null;
  }
  if (!PB_STORED_INSTANT.test(value)) {
    return null;
  }
  const instant = new Date(value.replace(" ", "T"));
  return Number.isFinite(instant.getTime()) ? instant : null;
}

export function assertFiniteInstant(instant: Date, label: string): Date {
  if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) {
    throw new Error(`${label} must be a finite instant`);
  }
  return instant;
}
