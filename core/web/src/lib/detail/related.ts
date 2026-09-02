import type { JoinedEntity } from "../types";
import { slugOf } from "./accessors";

export function indexById(entities: JoinedEntity[]): Map<string, JoinedEntity> {
  return new Map(entities.map((entity) => [entity.id, entity]));
}

export function resolveRef(
  id: unknown,
  byId: Map<string, JoinedEntity>,
): JoinedEntity | null {
  if (typeof id !== "string" || id.length === 0) {
    return null;
  }
  return byId.get(id) ?? null;
}

function relatedByType(
  treffpunktId: string,
  entities: JoinedEntity[],
  entitaet: "aktivitaet" | "ressource",
): JoinedEntity[] {
  return entities
    .filter((e) => e.entitaet === entitaet && e.treffpunkt_id === treffpunktId)
    .sort((a, b) => slugOf(a).localeCompare(slugOf(b)));
}

export function relatedAktivitaeten(
  treffpunktId: string,
  entities: JoinedEntity[],
): JoinedEntity[] {
  return relatedByType(treffpunktId, entities, "aktivitaet");
}

export function relatedRessourcen(
  treffpunktId: string,
  entities: JoinedEntity[],
): JoinedEntity[] {
  return relatedByType(treffpunktId, entities, "ressource");
}
