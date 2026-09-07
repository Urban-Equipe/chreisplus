export const HONEYPOT_FIELD = "firma";

export function isHoneypotFilled(fields: Record<string, string>): boolean {
  const v = fields[HONEYPOT_FIELD];
  return typeof v === "string" && v.trim() !== "";
}
