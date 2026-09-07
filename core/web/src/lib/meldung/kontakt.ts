import type { MeldungStatus } from "./types";

export function shouldClearKontakt(nextStatus: MeldungStatus): boolean {
  return nextStatus === "erledigt" || nextStatus === "abgelehnt";
}
