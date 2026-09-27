import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { EntityTyp } from "./validate";

export type HervorhebungSnapshotStatus = "tipp" | "fixiert" | "gesperrt";

export type HervorhebungEintrag = {
  entityId: string;
  entityTyp: EntityTyp;
  status: HervorhebungSnapshotStatus;
  sichtbarAb: Date | null;
  gueltigBis: Date | null;
};

export type HervorhebungenSnapshot = {
  instance: string;
  eintraege: HervorhebungEintrag[];
};

const ENTITY_TYPES = new Set<EntityTyp>([
  "treffpunkt",
  "aktivitaet",
  "ressource",
]);
const STATUSES = new Set<HervorhebungSnapshotStatus>([
  "tipp",
  "fixiert",
  "gesperrt",
]);

function parseJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path}: ${err.message}`, {
        cause: err,
      });
    }
    throw err;
  }
}

function requiredString(value: unknown, key: string, path: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`hervorhebungen.json missing ${key}: ${path}`);
  }
  return value;
}

function instantOrNull(value: unknown, key: string, path: string): Date | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`hervorhebungen.json bad ${key}: ${path}`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`hervorhebungen.json bad ${key}: ${path}`);
  }
  return parsed;
}

function eintrag(value: unknown, path: string): HervorhebungEintrag {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`hervorhebungen.json bad eintrag: ${path}`);
  }
  const rec = value as Record<string, unknown>;
  const entityTyp = requiredString(rec.entity_typ, "entity_typ", path);
  const status = requiredString(rec.status, "status", path);
  if (!ENTITY_TYPES.has(entityTyp as EntityTyp)) {
    throw new Error(`hervorhebungen.json bad entity_typ: ${path}`);
  }
  if (!STATUSES.has(status as HervorhebungSnapshotStatus)) {
    throw new Error(`hervorhebungen.json bad status: ${path}`);
  }
  return {
    entityId: requiredString(rec.entity_id, "entity_id", path),
    entityTyp: entityTyp as EntityTyp,
    status: status as HervorhebungSnapshotStatus,
    sichtbarAb: instantOrNull(rec.sichtbar_ab, "sichtbar_ab", path),
    gueltigBis: instantOrNull(rec.gueltig_bis, "gueltig_bis", path),
  };
}

export function loadHervorhebungenSnapshot(
  instanceDir: string,
): HervorhebungenSnapshot | null {
  const path = join(instanceDir, "state", "hervorhebungen.json");
  if (!existsSync(path)) {
    return null;
  }
  const data = parseJsonFile(path);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`hervorhebungen.json must be a mapping: ${path}`);
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.instance !== "string" || rec.instance.length === 0) {
    throw new Error(`hervorhebungen.json missing instance: ${path}`);
  }
  if (!Array.isArray(rec.eintraege)) {
    throw new Error(`hervorhebungen.json missing eintraege: ${path}`);
  }
  return {
    instance: rec.instance,
    eintraege: rec.eintraege.map((item) => eintrag(item, path)),
  };
}
