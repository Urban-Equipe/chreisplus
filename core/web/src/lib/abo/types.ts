export type AboFrequenz = "woechentlich" | "monatlich";

export type AboFilterVersion = 1;

export type AboRecord = {
  id: string;
  email: string;
  filterPath: string;
  filterVersion: AboFilterVersion;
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
  filterVersion: AboFilterVersion;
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
  filterVersion: AboFilterVersion;
  filterPath: string;
  frequenz: AboFrequenz;
};

export type AboPbConfig = {
  baseUrl: string;
  collection: string;
  apiToken: string;
};

export type AboConfirmInput = {
  bestaetigtAm: string;
  letztePruefungAm: string;
  naechsterLaufAm: string;
};

export type AboConfirmResult = {
  activated: boolean;
  bestaetigtAm: string;
  letztePruefungAm: string;
  naechsterLaufAm: string;
  ersetztAboId: string | null;
  frequenz: AboFrequenz;
};

export type AboBounceApplyResult = {
  action: "incremented" | "duplicate" | "deleted_abo" | "rejected";
};

export type AboBounceResetResult = {
  reset: boolean;
};

export type AboClient = ReturnType<
  typeof import("./pocketbase").createAboClient
>;
