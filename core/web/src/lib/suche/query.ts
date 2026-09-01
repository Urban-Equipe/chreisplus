export function normalizeQuery(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  return raw.trim();
}
