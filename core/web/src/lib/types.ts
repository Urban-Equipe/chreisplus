export type EntityType =
  | "treffpunkt"
  | "aktivitaet"
  | "ressource"
  | "organisation";

export type Wochentag =
  | "montag"
  | "dienstag"
  | "mittwoch"
  | "donnerstag"
  | "freitag"
  | "samstag"
  | "sonntag";

export type Kontakt = {
  website?: string | null;
  email?: string | null;
  telefonnummern?: string[];
};

export type Oeffnungszeit = {
  bezeichnung: Record<string, string>;
  wochentage: Partial<Record<Wochentag, string | null>>;
};

export type MerkmalGruppe =
  | "ausstattung"
  | "zielgruppe"
  | "zugaenglichkeit"
  | "hinweis";

export type Merkmal = {
  gruppe: MerkmalGruppe;
  bezeichnung: Record<string, string>;
  werte: string[];
};

export type JoinedEntity = Record<string, unknown> & {
  id: string;
  external_id: string;
  source: string;
  last_seen: string | null;
  first_seen: string;
  entitaet: EntityType;
};

export type Inventory = {
  byEntitaet: Record<EntityType, number>;
  bySource: Record<string, number>;
  lastSeenSet: number;
  lastSeenMissing: number;
  total: number;
};

export type RunReport = {
  new: number;
  changed: number;
  removed: number;
  errors: unknown[];
  skipped: number;
  duration: number;
  sources: unknown[];
  alerts: unknown[];
};

export type SourceHealthRow = {
  id: string;
  status: string;
  health: string | null;
  itemCount: number | null;
};
