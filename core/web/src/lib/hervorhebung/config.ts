import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

export type HervorhebungConfig = {
  plaetze: number;
  zyklusStunden: number;
  intervallMinMinuten: number;
  tippLaufzeitTage: number;
  aktivitaetVorlaufTage: number;
  auswahl: "reihum";
};

const cache = new Map<string, HervorhebungConfig>();

/** Clears the module-level config cache (tests only). */
export function resetHervorhebungCache(): void {
  cache.clear();
}

export function loadHervorhebung(instanceDir: string): HervorhebungConfig {
  const key = resolve(instanceDir);
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const loaded = loadUncached(key);
  cache.set(key, loaded);
  return loaded;
}

function loadUncached(instanceDir: string): HervorhebungConfig {
  const path = join(instanceDir, "hervorhebung.yml");
  if (!existsSync(path)) {
    throw new Error(`Missing hervorhebung.yml at ${path}`);
  }
  const raw = parse(readFileSync(path, "utf8"));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`hervorhebung.yml must be a mapping: ${path}`);
  }
  const rec = raw as Record<string, unknown>;
  return {
    plaetze: positiveInt(rec.plaetze, "plaetze", path),
    zyklusStunden: positiveInt(rec.zyklus_stunden, "zyklus_stunden", path),
    intervallMinMinuten: positiveInt(
      rec.intervall_min_minuten,
      "intervall_min_minuten",
      path,
    ),
    tippLaufzeitTage: positiveInt(
      rec.tipp_laufzeit_tage,
      "tipp_laufzeit_tage",
      path,
    ),
    aktivitaetVorlaufTage: positiveInt(
      rec.aktivitaet_vorlauf_tage,
      "aktivitaet_vorlauf_tage",
      path,
    ),
    auswahl: auswahlOf(rec.auswahl, path),
  };
}

function positiveInt(value: unknown, key: string, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(
      `hervorhebung.yml ${key} must be a positive integer: ${path}`,
    );
  }
  return value;
}

function auswahlOf(value: unknown, path: string): "reihum" {
  if (value !== "reihum") {
    throw new Error(`hervorhebung.yml auswahl must be reihum: ${path}`);
  }
  return "reihum";
}
