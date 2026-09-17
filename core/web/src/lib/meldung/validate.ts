import { normalizeWebsiteInput } from "../detail/treffpunkt-model";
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

/**
 * Every field below is attacker controlled. The caps keep payloads small
 * enough for PocketBase storage and moderation mail; they mirror the `max`
 * values in core/pocketbase/pb_migrations/1788786721_meldungen.js and
 * core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js.
 */
export const MAX_LENGTHS = {
  freitext: 2000,
  context: 500,
  quelle_url: 2000,
  kontakt: 254,
  organisation_name: 500,
  kontakt_name: 200,
} as const;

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

function isConsentTrue(raw: string | undefined): boolean {
  return raw === "true";
}

export function validateMeldungForm(
  fields: MeldungFormFields,
): { ok: true; value: ValidatedMeldung } | { ok: false; error: string } {
  const typ = fields.typ?.trim();
  const kontaktRaw = trimOrNull(fields.kontakt);
  if (
    kontaktRaw !== null &&
    (kontaktRaw.length > MAX_LENGTHS.kontakt || !isEmail(kontaktRaw))
  ) {
    return { ok: false, error: "kontakt" };
  }
  const freitext = trimOrNull(fields.freitext);
  if (freitext !== null && freitext.length > MAX_LENGTHS.freitext) {
    return { ok: false, error: "freitext_zu_lang" };
  }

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
    if (
      [eintrag_id, eintrag_titel, eintrag_source, eintrag_stand].some(
        (value) => value.length > MAX_LENGTHS.context,
      )
    ) {
      return { ok: false, error: "korrektur_context_zu_lang" };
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
    if (quelle_url.length > MAX_LENGTHS.quelle_url || !isHttpUrl(quelle_url)) {
      return { ok: false, error: "quelle_url" };
    }
    return {
      ok: true,
      value: { typ: "quelle", quelle_url, freitext, kontakt: kontaktRaw },
    };
  }

  if (typ === "organisation") {
    const organisation_name = fields.organisation_name?.trim() ?? "";
    const quelle_url = fields.quelle_url?.trim() ?? "";
    const kontakt_name = fields.kontakt_name?.trim() ?? "";
    if (
      !organisation_name ||
      organisation_name.length > MAX_LENGTHS.organisation_name
    ) {
      return { ok: false, error: "organisation_name" };
    }
    const quelle_url_normalized = normalizeWebsiteInput(quelle_url);
    if (
      quelle_url.length > MAX_LENGTHS.quelle_url ||
      quelle_url_normalized === null ||
      quelle_url_normalized.length > MAX_LENGTHS.quelle_url ||
      !isHttpUrl(quelle_url_normalized)
    ) {
      return { ok: false, error: "quelle_url" };
    }
    if (!kontakt_name || kontakt_name.length > MAX_LENGTHS.kontakt_name) {
      return { ok: false, error: "kontakt_name" };
    }
    if (kontaktRaw === null) {
      return { ok: false, error: "kontakt" };
    }
    if (!isConsentTrue(fields.einwilligung_erfassung)) {
      return { ok: false, error: "einwilligung_erfassung" };
    }
    if (!isConsentTrue(fields.einwilligung_spielregeln)) {
      return { ok: false, error: "einwilligung_spielregeln" };
    }
    return {
      ok: true,
      value: {
        typ: "organisation",
        organisation_name,
        quelle_url: quelle_url_normalized,
        kontakt_name,
        kontakt: kontaktRaw,
        freitext,
        einwilligung_erfassung: true,
        einwilligung_spielregeln: true,
      },
    };
  }

  return { ok: false, error: "typ" };
}
