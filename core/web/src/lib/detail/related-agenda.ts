import type { JoinedEntity } from "../types";
import { type AgendaRow, agendaRows, partitionAgendaRows } from "../zeit/rows";
import { relatedAktivitaetenWindow, remainingWindow } from "../zeit/windows";

/** Occurrences shown before «Alle Termine anzeigen» on a Treffpunkt. */
export const TREFFPUNKT_TERMINE_PREVIEW = 5;

export function previewAgendaRows(
  rows: AgendaRow[],
  limit = TREFFPUNKT_TERMINE_PREVIEW,
): { preview: AgendaRow[]; rest: AgendaRow[] } {
  if (rows.length <= limit) {
    return { preview: rows, rest: [] };
  }
  const cutDay = rows[limit - 1]?.dayKey;
  let end = limit;
  while (end < rows.length && rows[end]?.dayKey === cutDay) {
    end += 1;
  }
  return {
    preview: rows.slice(0, end),
    rest: rows.slice(end),
  };
}

export function relatedAktivitaetenRemaining(
  related: JoinedEntity[],
  now: Date,
): AgendaRow[] {
  const cal = relatedAktivitaetenWindow(now);
  const remaining = remainingWindow(cal, now);
  return partitionAgendaRows(agendaRows(related, cal), remaining, now, cal)
    .remaining;
}
