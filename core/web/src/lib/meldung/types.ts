export type MeldungTyp = "korrektur" | "quelle" | "einzelerfassung";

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
    };
