export type AboFrequenz = "woechentlich" | "monatlich";

export type AboRecord = {
  id: string;
  email: string;
  filterPath: string;
  filterVersion: number;
  frequenz: AboFrequenz;
  bestaetigtAm: string | null;
  letztePruefungAm: string | null;
  letzterVersandAm: string | null;
  naechsterLaufAm: string | null;
  hardBounces: number;
  letzterVersandSchluessel: string | null;
  letzterHardBounceSchluessel: string | null;
  versandLeaseToken: string | null;
  versandLeaseBis: string | null;
  ersetztAboId: string | null;
  created: string;
  updated: string;
};

export type AboCreate = {
  email: string;
  filterPath: string;
  filterVersion: number;
  frequenz: AboFrequenz;
  hardBounces?: number;
  bestaetigtAm?: string | null;
  letztePruefungAm?: string | null;
  letzterVersandAm?: string | null;
  naechsterLaufAm?: string | null;
  letzterVersandSchluessel?: string | null;
  letzterHardBounceSchluessel?: string | null;
  ersetztAboId?: string | null;
};

export type AboPatch = Partial<
  Pick<
    AboRecord,
    | "email"
    | "filterPath"
    | "filterVersion"
    | "frequenz"
    | "bestaetigtAm"
    | "letztePruefungAm"
    | "letzterVersandAm"
    | "naechsterLaufAm"
    | "hardBounces"
    | "letzterVersandSchluessel"
    | "letzterHardBounceSchluessel"
    | "ersetztAboId"
  >
>;

export type AboExactKey = {
  email: string;
  filterVersion: number;
  filterPath: string;
  frequenz: AboFrequenz;
};

export type AboPbConfig = {
  baseUrl: string;
  collection: string;
  apiToken: string;
};

export type AboClient = ReturnType<typeof import("./pocketbase").createAboClient>;
