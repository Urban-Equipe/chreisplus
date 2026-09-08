export type EntityType =
  | "treffpunkt"
  | "aktivitaet"
  | "ressource"
  | "organisation";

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
