import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { SEASON_KEYS, type SeasonKey } from "./types";

export function loadSaisonSnapshot(instanceDir: string): SeasonKey | null {
  const path = join(instanceDir, "state", "saison.json");
  if (!existsSync(path)) {
    return null;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return null;
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.instance !== "string" || rec.instance.length === 0) {
    return null;
  }
  if (rec.instance !== basename(instanceDir)) {
    return null;
  }
  if (typeof rec.saison !== "string") {
    return null;
  }
  if (!SEASON_KEYS.includes(rec.saison as SeasonKey)) {
    return null;
  }
  return rec.saison as SeasonKey;
}
