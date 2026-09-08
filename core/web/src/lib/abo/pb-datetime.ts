/** PocketBase 0.40.2 datetime filter literals use a space, not RFC3339 `T`. */
export function formatPbDateTime(instant: Date): string {
  if (!Number.isFinite(instant.getTime())) {
    throw new Error("Invalid instant");
  }
  return instant.toISOString().replace("T", " ");
}

export function parseStoredInstant(
  value: string | null | undefined,
): Date | null {
  if (value == null || value === "") {
    return null;
  }
  const direct = new Date(value);
  if (Number.isFinite(direct.getTime())) {
    return direct;
  }
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const retried = new Date(normalized);
  return Number.isFinite(retried.getTime()) ? retried : null;
}

export function assertFiniteInstant(instant: Date, label: string): Date {
  if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) {
    throw new Error(`${label} must be a finite instant`);
  }
  return instant;
}
