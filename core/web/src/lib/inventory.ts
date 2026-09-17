import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type {
  EntityType,
  Inventory,
  JoinedEntity,
  RunReport,
  SourceHealthRow,
} from "./types";

const EMPTY_BY_ENTITAET: Record<EntityType, number> = {
  treffpunkt: 0,
  aktivitaet: 0,
  ressource: 0,
  organisation: 0,
};

export function buildInventory(entities: JoinedEntity[]): Inventory {
  const byEntitaet = { ...EMPTY_BY_ENTITAET };
  const bySource: Record<string, number> = {};
  let lastSeenSet = 0;
  let lastSeenMissing = 0;
  for (const entity of entities) {
    byEntitaet[entity.entitaet] += 1;
    bySource[entity.source] = (bySource[entity.source] ?? 0) + 1;
    if (entity.last_seen) {
      lastSeenSet += 1;
    } else {
      lastSeenMissing += 1;
    }
  }
  return {
    byEntitaet,
    bySource,
    lastSeenSet,
    lastSeenMissing,
    total: entities.length,
  };
}

function isRunReport(value: unknown): value is RunReport {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const o = value as Record<string, unknown>;
  return (
    typeof o.new === "number" &&
    typeof o.changed === "number" &&
    typeof o.removed === "number" &&
    Array.isArray(o.errors) &&
    typeof o.skipped === "number" &&
    typeof o.duration === "number" &&
    Array.isArray(o.sources) &&
    Array.isArray(o.alerts)
  );
}

export function loadRunReport(instanceDir: string): RunReport | null {
  const path = join(instanceDir, "state", "run-report.json");
  if (!existsSync(path)) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path}: ${err.message}`, {
        cause: err,
      });
    }
    throw err;
  }
  if (!isRunReport(parsed)) {
    throw new Error(`Invalid run-report.json at ${path}`);
  }
  return parsed;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function sourceHealthRows(report: RunReport): SourceHealthRow[] {
  return report.sources.map((raw) => {
    const source = asRecord(raw);
    const health = source.health;
    return {
      id: typeof source.id === "string" ? source.id : "",
      status: typeof source.status === "string" ? source.status : "",
      health:
        health === "ok" || health === "warn" || health === "fail"
          ? health
          : null,
      itemCount:
        typeof source.item_count === "number" ? source.item_count : null,
    };
  });
}
