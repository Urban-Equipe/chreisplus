import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import type { EntityType, JoinedEntity } from "./types";
import { validateEntity } from "./validate";

const FOLDER_TO_ENTITAET: Record<string, EntityType> = {
  treffpunkte: "treffpunkt",
  aktivitaeten: "aktivitaet",
  ressourcen: "ressource",
  organisationen: "organisation",
};

const PREFIX: Record<EntityType, string> = {
  treffpunkt: "tp_",
  aktivitaet: "ak_",
  ressource: "rs_",
  organisation: "og_",
};

function jsonFiles(dataDir: string): string[] {
  if (!existsSync(dataDir)) {
    return [];
  }
  const names = readdirSync(dataDir, { recursive: true, encoding: "utf8" });
  const files: string[] = [];
  for (const name of names) {
    const path = join(dataDir, name);
    if (path.endsWith(".json") && statSync(path).isFile()) {
      files.push(path);
    }
  }
  return files.sort();
}

function parseJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path}: ${err.message}`, { cause: err });
    }
    throw err;
  }
}

function loadLastSeen(instanceDir: string): Record<string, string> {
  const path = join(instanceDir, "state", "last_seen.json");
  if (!existsSync(path)) {
    return {};
  }
  const data = parseJsonFile(path) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    out[String(key)] = String(value);
  }
  return out;
}

export function loadEntities(instanceDir: string): JoinedEntity[] {
  const lastSeen = loadLastSeen(instanceDir);
  const dataDir = join(instanceDir, "data");
  const entities: JoinedEntity[] = [];
  for (const path of jsonFiles(dataDir)) {
    const disk = parseJsonFile(path) as Record<string, unknown>;
    const folder = relative(dataDir, path).split(sep)[0];
    const entitaet = FOLDER_TO_ENTITAET[folder];
    if (!entitaet) {
      throw new Error(`Unknown data folder '${folder}' in ${path}`);
    }
    validateEntity(disk, entitaet, path);
    const id = disk.id;
    if (typeof id !== "string" || !id.startsWith(PREFIX[entitaet])) {
      throw new Error(`id prefix does not match folder ${entitaet} in ${path}`);
    }
    const externalId = disk.external_id;
    const source = disk.source;
    if (typeof externalId !== "string" || typeof source !== "string") {
      throw new Error(`missing external_id or source in ${path}`);
    }
    const last = lastSeen[externalId];
    entities.push({
      ...disk,
      id,
      external_id: externalId,
      source,
      entitaet,
      last_seen: last === undefined ? null : last,
    });
  }
  return entities;
}
