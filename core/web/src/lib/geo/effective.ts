import { stringField } from "../detail/accessors";
import { resolveRef } from "../detail/related";
import type { JoinedEntity } from "../types";
import { resolveOrganisation } from "./organisation";

export function effectiveQuartier(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  if (entity.entitaet === "treffpunkt") return stringField(entity, "quartier");
  // Aktivitäten and Ressourcen with own coordinates carry their own Quartier.
  if (entity.entitaet === "aktivitaet" || entity.entitaet === "ressource") {
    const own = stringField(entity, "quartier");
    if (own !== null) return own;
  }
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt !== null && treffpunkt.entitaet === "treffpunkt") {
    return stringField(treffpunkt, "quartier");
  }
  const org = resolveOrganisation(entity, byId);
  return org !== null ? stringField(org, "quartier") : null;
}
