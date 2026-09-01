const LABELS: Record<string, string> = {
  treffpunkt: "Treffpunkt",
  aktivitaet: "Aktivität",
  ressource: "Ressource",
};

export function entitaetLabel(code: string | undefined): string | null {
  if (code === undefined) return null;
  return LABELS[code] ?? null;
}
