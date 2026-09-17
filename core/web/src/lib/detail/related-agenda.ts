import type { JoinedEntity } from "../types";
import { type AgendaRow, agendaRows, partitionAgendaRows } from "../zeit/rows";
import { relatedAktivitaetenWindow, remainingWindow } from "../zeit/windows";

export function relatedAktivitaetenRemaining(
  related: JoinedEntity[],
  now: Date,
): AgendaRow[] {
  const cal = relatedAktivitaetenWindow(now);
  const remaining = remainingWindow(cal, now);
  return partitionAgendaRows(agendaRows(related, cal), remaining, now, cal)
    .remaining;
}
