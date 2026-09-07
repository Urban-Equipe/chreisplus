import type {
  KorrekturKategorie,
  MeldungFormFields,
  ValidatedMeldung,
} from "./types";

const KATEGORIEN = new Set<KorrekturKategorie>([
  "nicht_mehr",
  "zeit",
  "ort",
  "kategorie",
  "unvollstaendig",
  "anderes",
]);

function trimOrNull(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const t = raw.trim();
  return t === "" ? null : t;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateMeldungForm(
  fields: MeldungFormFields,
): { ok: true; value: ValidatedMeldung } | { ok: false; error: string } {
  const typ = fields.typ?.trim();
  const kontaktRaw = trimOrNull(fields.kontakt);
  if (kontaktRaw !== null && !isEmail(kontaktRaw)) {
    return { ok: false, error: "kontakt" };
  }
  const freitext = trimOrNull(fields.freitext);

  if (typ === "korrektur") {
    const eintrag_id = fields.eintrag_id?.trim() ?? "";
    const eintrag_titel = fields.eintrag_titel?.trim() ?? "";
    const eintrag_source = fields.eintrag_source?.trim() ?? "";
    const eintrag_stand = fields.eintrag_stand?.trim() ?? "";
    const kategorie = fields.kategorie?.trim() as
      | KorrekturKategorie
      | undefined;
    if (!eintrag_id || !eintrag_titel || !eintrag_source || !eintrag_stand) {
      return { ok: false, error: "korrektur_context" };
    }
    if (!kategorie || !KATEGORIEN.has(kategorie)) {
      return { ok: false, error: "kategorie" };
    }
    return {
      ok: true,
      value: {
        typ: "korrektur",
        eintrag_id,
        eintrag_titel,
        eintrag_source,
        eintrag_stand,
        kategorie,
        freitext,
        kontakt: kontaktRaw,
      },
    };
  }

  if (typ === "quelle") {
    const quelle_url = fields.quelle_url?.trim() ?? "";
    if (!isHttpUrl(quelle_url)) {
      return { ok: false, error: "quelle_url" };
    }
    return {
      ok: true,
      value: { typ: "quelle", quelle_url, freitext, kontakt: kontaktRaw },
    };
  }

  return { ok: false, error: "typ" };
}
