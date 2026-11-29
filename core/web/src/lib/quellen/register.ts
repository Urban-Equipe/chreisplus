import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

import { LIST_HEADING, TYPE_LABEL } from "../liste/constants";
import { loadEntities } from "../load-entities";
import type { EntityType } from "../types";
import { loadQuellenAktivSnapshot } from "./aktiv";

export const QUELLEN_INTRO =
  "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.";
export const QUELLEN_EMPTY = "Zurzeit sind keine aktiven Quellen eingetragen.";

const CATALOGUE_TYPES = ["treffpunkt", "aktivitaet", "ressource"] as const;

export type QuelleSourceRow = {
  id: string;
  name: string;
  entitaet: EntityType;
  href: string | null;
  stand: string | null;
};

export type QuelleOrgCardModel = {
  name: string;
  website: string | null;
  quartier: string | null;
  stand: string | null;
  counts: {
    treffpunkt: number;
    aktivitaet: number;
    ressource: number;
  };
  sources: QuelleSourceRow[];
};

type RawSource = {
  id: string;
  name: string;
  organisationName: string;
  entitaet: EntityType;
  url: string;
  public_url: string | null;
  website: string | null;
  quartier: string | null;
};

function isEntityType(value: unknown): value is EntityType {
  return (
    value === "treffpunkt" ||
    value === "aktivitaet" ||
    value === "ressource" ||
    value === "organisation"
  );
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function httpHref(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }
  return null;
}

function publicHref(publicUrl: string | null, url: string): string | null {
  return httpHref(publicUrl) ?? httpHref(url);
}

function deCompare(a: string, b: string): number {
  return a.localeCompare(b, "de");
}

function loadSourceRuns(instanceDir: string): Record<string, string> {
  const path = join(instanceDir, "state", "source_runs.json");
  if (!existsSync(path)) {
    return {};
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path}: ${err.message}`, {
        cause: err,
      });
    }
    throw err;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`source_runs.json must be a mapping: ${path}`);
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    const stand = parseableStand(value);
    if (stand !== null) {
      out[key] = stand;
    }
  }
  return out;
}

function parseableStand(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))) {
    return null;
  }
  return value;
}

function latestStand(stands: (string | null)[]): string | null {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const stand of stands) {
    if (stand === null) {
      continue;
    }
    const ms = Date.parse(stand);
    if (Number.isNaN(ms)) {
      continue;
    }
    if (ms > bestMs) {
      best = stand;
      bestMs = ms;
    }
  }
  return best;
}

function parseQuelleFile(path: string): { aktiv: boolean; source: RawSource } {
  const raw = parse(readFileSync(path, "utf8")) as unknown;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${path}: expected mapping`);
  }
  const doc = raw as Record<string, unknown>;
  const org = doc.organisation;
  if (org === null || typeof org !== "object" || Array.isArray(org)) {
    throw new Error(`${path}: missing organisation.name`);
  }
  const orgRec = org as Record<string, unknown>;
  if (typeof doc.id !== "string" || doc.id.length === 0) {
    throw new Error(`${path}: missing id`);
  }
  if (typeof doc.name !== "string" || doc.name.length === 0) {
    throw new Error(`${path}: missing name`);
  }
  if (typeof orgRec.name !== "string" || orgRec.name.length === 0) {
    throw new Error(`${path}: missing organisation.name`);
  }
  if (typeof doc.aktiv !== "boolean") {
    throw new Error(`${path}: missing aktiv`);
  }
  if (!isEntityType(doc.entitaet)) {
    throw new Error(`${path}: missing entitaet`);
  }
  if (typeof doc.url !== "string") {
    throw new Error(`${path}: missing url`);
  }
  return {
    aktiv: doc.aktiv,
    source: {
      id: doc.id,
      name: doc.name,
      organisationName: orgRec.name,
      entitaet: doc.entitaet,
      url: doc.url,
      public_url: nonEmptyString(doc.public_url),
      website: httpHref(nonEmptyString(orgRec.website)),
      quartier: nonEmptyString(orgRec.quartier),
    },
  };
}

export function sourceTypeLabel(entitaet: EntityType): string {
  if (entitaet === "organisation") {
    return "Organisation";
  }
  return TYPE_LABEL[entitaet];
}

export function formatErfassteEntitaeten(
  counts: QuelleOrgCardModel["counts"],
): string | null {
  const parts: string[] = [];
  for (const type of CATALOGUE_TYPES) {
    const n = counts[type];
    if (n > 0) {
      parts.push(`${n} ${LIST_HEADING[type]}`);
    }
  }
  return parts.length === 0 ? null : parts.join(" | ");
}

export function loadQuellenverzeichnis(
  instanceDir: string,
): QuelleOrgCardModel[] {
  const dir = join(instanceDir, "quellen");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return [];
  }
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".yml"))
    .sort()
    .map((name) => join(dir, name));
  const snapshot = loadQuellenAktivSnapshot(instanceDir);
  const active: RawSource[] = [];
  for (const path of files) {
    const parsed = parseQuelleFile(path);
    const snap = snapshot?.quellen[parsed.source.id];
    const listed = snap === undefined ? parsed.aktiv : snap !== false;
    if (listed) {
      active.push(parsed.source);
    }
  }
  if (active.length === 0) {
    return [];
  }
  const runs = loadSourceRuns(instanceDir);
  const emptyCounts = () => ({
    treffpunkt: 0,
    aktivitaet: 0,
    ressource: 0,
  });
  const countsBySource: Record<string, QuelleOrgCardModel["counts"]> = {};
  for (const entity of loadEntities(instanceDir)) {
    if (
      entity.entitaet === "treffpunkt" ||
      entity.entitaet === "aktivitaet" ||
      entity.entitaet === "ressource"
    ) {
      let bucket = countsBySource[entity.source];
      if (bucket === undefined) {
        bucket = emptyCounts();
        countsBySource[entity.source] = bucket;
      }
      bucket[entity.entitaet] += 1;
    }
  }
  const groups = new Map<string, RawSource[]>();
  for (const source of active) {
    const list = groups.get(source.organisationName) ?? [];
    list.push(source);
    groups.set(source.organisationName, list);
  }
  const cards: QuelleOrgCardModel[] = [];
  for (const [name, members] of groups) {
    members.sort((a, b) => deCompare(a.name, b.name));
    const website =
      members.map((m) => m.website).find((v) => v !== null) ?? null;
    const quartier =
      members.map((m) => m.quartier).find((v) => v !== null) ?? null;
    const sources: QuelleSourceRow[] = members.map((m) => ({
      id: m.id,
      name: m.name,
      entitaet: m.entitaet,
      href: publicHref(m.public_url, m.url),
      stand: runs[m.id] ?? null,
    }));
    const counts = emptyCounts();
    for (const row of sources) {
      const add = countsBySource[row.id];
      if (add) {
        counts.treffpunkt += add.treffpunkt;
        counts.aktivitaet += add.aktivitaet;
        counts.ressource += add.ressource;
      }
    }
    cards.push({
      name,
      website,
      quartier,
      stand: latestStand(sources.map((s) => s.stand)),
      counts,
      sources,
    });
  }
  cards.sort((a, b) => deCompare(a.name, b.name));
  return cards;
}
