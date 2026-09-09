import { stringField } from "../detail/accessors";
import { resolveRef } from "../detail/related";
import type { JoinedEntity } from "../types";

export function effectiveQuartier(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  if (entity.entitaet === "treffpunkt") return stringField(entity, "quartier");
  if (entity.entitaet === "aktivitaet") {
    const own = stringField(entity, "quartier");
    if (own !== null) return own;
  }
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") return null;
  return stringField(treffpunkt, "quartier");
}
