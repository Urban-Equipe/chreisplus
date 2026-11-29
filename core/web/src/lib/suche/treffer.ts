/**
 * Search results grouped by type (decided 2026-11-29, option B of
 * «Chreis+ Suchtreffer»). Pure: the client renders what this returns.
 */
import type { SucheScope } from "./filters";

export type SucheTyp = Exclude<SucheScope, "">;

export type Treffer = {
  url: string;
  excerpt: string;
  meta: Record<string, string>;
};

export type TrefferGruppe = {
  typ: SucheTyp;
  /** Current and coming hits in Pagefind order. */
  kommend: Treffer[];
  /** Aktivitäten that are over, in Pagefind order. */
  vergangen: Treffer[];
};

/** Hits per group before “Alle … anzeigen” when every type is shown. */
export const GRUPPE_VORSCHAU = 3;

const TYPEN: readonly SucheTyp[] = ["aktivitaet", "treffpunkt", "ressource"];

export const GRUPPE_TITEL: Record<SucheTyp, string> = {
  aktivitaet: "Aktivitäten",
  treffpunkt: "Treffpunkte",
  ressource: "Ressourcen",
};

function isTyp(value: string | undefined): value is SucheTyp {
  return (TYPEN as readonly (string | undefined)[]).includes(value);
}

/** The viewer's calendar day as `YYYY-MM-DD`. */
export function heuteIso(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function plusTage(dayIso: string, tage: number): string {
  const [y, m, d] = dayIso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + tage, 12));
  return date.toISOString().slice(0, 10);
}

/**
 * An Aktivität whose last day lies before today. Written repetitions never
 * are; an RRULE series is past only after its last occurrence, and an
 * endless one never.
 */
export function istVergangen(
  meta: Record<string, string>,
  heute: string,
): boolean {
  if (meta.entitaet !== "aktivitaet" || meta.wiederholung !== undefined) {
    return false;
  }
  if (meta.serie !== undefined) {
    return meta.bis !== undefined && meta.bis < heute;
  }
  const bis = meta.bis ?? meta.tag;
  return bis !== undefined && bis < heute;
}

/** Groups in the order of each type's best hit; hits outside a type are dropped. */
export function gruppiereTreffer(
  hits: readonly Treffer[],
  heute: string,
): TrefferGruppe[] {
  const gruppen = new Map<SucheTyp, TrefferGruppe>();
  for (const hit of hits) {
    const typ = hit.meta.entitaet;
    if (!isTyp(typ)) continue;
    let gruppe = gruppen.get(typ);
    if (gruppe === undefined) {
      gruppe = { typ, kommend: [], vergangen: [] };
      gruppen.set(typ, gruppe);
    }
    (istVergangen(hit.meta, heute) ? gruppe.vergangen : gruppe.kommend).push(
      hit,
    );
  }
  return [...gruppen.values()];
}

/** “Heute”, “Morgen” or the date from the index. */
export function datumText(
  meta: Record<string, string>,
  heute: string,
): string | null {
  const datum = meta.datum;
  if (datum === undefined) return null;
  if (meta.serie !== undefined) return datum;
  const eintaegig =
    meta.tag !== undefined && meta.tag === (meta.bis ?? meta.tag);
  if (eintaegig && meta.tag === heute) return "Heute";
  if (eintaegig && meta.tag === plusTage(heute, 1)) return "Morgen";
  return datum;
}

/**
 * The facts under a title, as separate parts the client joins with “|”.
 * The first part is the lead fact (date, Quartier, or host).
 */
export function faktenTeile(
  meta: Record<string, string>,
  heute: string,
): string[] {
  const teile: string[] = [];
  const push = (value: string | null | undefined) => {
    if (value !== null && value !== undefined && value !== "")
      teile.push(value);
  };
  switch (meta.entitaet) {
    case "aktivitaet":
      if (meta.wiederholung !== undefined) {
        push(meta.wiederholung);
      } else if (
        meta.serie !== undefined &&
        meta.tag !== undefined &&
        meta.tag <= heute
      ) {
        // A running series: its first date is history, its clock still holds.
        push("Regelmässig");
        if (meta.bis_datum !== undefined) push(`bis ${meta.bis_datum}`);
        push(meta.zeit);
      } else {
        push(datumText(meta, heute));
        push(meta.zeit);
      }
      push(meta.ort);
      break;
    case "treffpunkt":
      push(meta.quartier);
      if (meta.kreis !== undefined) push(`Kreis ${meta.kreis}`);
      push(meta.art);
      break;
    case "ressource":
      push(meta.host);
      break;
  }
  return teile;
}

/** Words Pagefind marked in an excerpt, lower case. */
function markierteWoerter(excerpt: string): string[] {
  const woerter: string[] = [];
  for (const match of excerpt.matchAll(/<mark>(.*?)<\/mark>/gu)) {
    const wort = match[1]
      .replace(/<[^>]*>/gu, "")
      .trim()
      .toLowerCase();
    if (wort !== "") woerter.push(wort);
  }
  return woerter;
}

/**
 * Show the excerpt only when it explains the hit: some marked word that the
 * title does not already contain.
 */
export function zeigeAuszug(title: string, excerpt: string): boolean {
  const woerter = markierteWoerter(excerpt);
  if (woerter.length === 0) return false;
  const titel = title.toLowerCase();
  return woerter.some(
    (wort) => !titel.includes(wort.replace(/[.,;:!?]+$/u, "")),
  );
}
