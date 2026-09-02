import { readFileSync } from "node:fs";
import { join } from "node:path";

import Ajv2020 from "ajv/dist/2020.js";

import { requireSchemasDir } from "./paths";
import type { EntityType } from "./types";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validators = new Map<EntityType, ReturnType<Ajv2020["compile"]>>();

function validator(entitaet: EntityType) {
  const cached = validators.get(entitaet);
  if (cached) {
    return cached;
  }
  const schemasDir = requireSchemasDir();
  const schema = JSON.parse(
    readFileSync(join(schemasDir, `${entitaet}.json`), "utf8"),
  );
  const fn = ajv.compile(schema);
  validators.set(entitaet, fn);
  return fn;
}

export function validateEntity(
  doc: Record<string, unknown>,
  entitaet: EntityType,
  path = "",
): void {
  const fn = validator(entitaet);
  if (!fn(doc)) {
    const details = (fn.errors ?? [])
      .map((e) => `${e.instancePath} ${e.message}`)
      .join("; ");
    throw new Error(
      `Schema ${entitaet} violated${path ? ` in ${path}` : ""}: ${details}`,
    );
  }
  if (entitaet === "ressource") {
    const tid = doc.treffpunkt_id;
    const lat = doc.lat;
    const lon = doc.lon;
    const hasTp = typeof tid === "string" && tid.trim() !== "";
    const hasGeo = Number.isFinite(lat) && Number.isFinite(lon);
    if (!hasTp && !hasGeo) {
      throw new Error(
        `Schema ressource violated${path ? ` in ${path}` : ""}: treffpunkt_id or lat+lon must be set`,
      );
    }
  }
}
