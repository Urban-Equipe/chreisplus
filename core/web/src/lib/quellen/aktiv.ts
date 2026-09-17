import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type QuellenAktivSnapshot = {
  instance: string;
  quellen: Record<string, boolean>;
};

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

export function loadQuellenAktivSnapshot(
  instanceDir: string,
): QuellenAktivSnapshot | null {
  const path = join(instanceDir, "state", "quellen_aktiv.json");
  if (!existsSync(path)) {
    return null;
  }
  const data = parseJsonFile(path);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`quellen_aktiv.json must be a mapping: ${path}`);
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.instance !== "string" || rec.instance.length === 0) {
    throw new Error(`quellen_aktiv.json missing instance: ${path}`);
  }
  const quellen = rec.quellen;
  if (
    quellen === null ||
    typeof quellen !== "object" ||
    Array.isArray(quellen)
  ) {
    throw new Error(`quellen_aktiv.json missing quellen: ${path}`);
  }
  const map: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(quellen)) {
    if (typeof value !== "boolean") {
      throw new Error(`quellen_aktiv.json non-bool value for ${key}: ${path}`);
    }
    map[key] = value;
  }
  return { instance: rec.instance, quellen: map };
}

export function isQuelleOff(
  snapshot: QuellenAktivSnapshot | null,
  sourceId: string,
): boolean {
  if (snapshot === null) {
    return false;
  }
  return snapshot.quellen[sourceId] === false;
}
