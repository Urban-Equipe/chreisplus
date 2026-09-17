export type MeldungTyp =
  | "korrektur"
  | "quelle"
  | "einzelerfassung"
  | "organisation";

export type KorrekturKategorie =
  | "nicht_mehr"
  | "zeit"
  | "ort"
  | "kategorie"
  | "unvollstaendig"
  | "anderes";

export type MeldungStatus =
  | "eingereicht"
  | "bestaetigt"
  | "abgelehnt"
  | "erledigt";

export type MeldungFormFields = Record<string, string>;

export type ValidatedMeldung =
  | {
      typ: "korrektur";
      eintrag_id: string;
      eintrag_titel: string;
      eintrag_source: string;
      eintrag_stand: string;
      kategorie: KorrekturKategorie;
      freitext: string | null;
      kontakt: string | null;
    }
  | {
      typ: "quelle";
      quelle_url: string;
      freitext: string | null;
      kontakt: string | null;
    }
  | {
      typ: "organisation";
      organisation_name: string;
      quelle_url: string;
      kontakt_name: string;
      kontakt: string;
      freitext: string | null;
      einwilligung_erfassung: true;
      einwilligung_spielregeln: true;
    };
