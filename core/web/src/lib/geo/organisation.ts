import { stringField } from "../detail/accessors";
import { resolveRef } from "../detail/related";
import type { JoinedEntity } from "../types";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function resolveOrganisation(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): JoinedEntity | null {
  const direct = resolveRef(entity.organisation_id, byId);
  const fallback =
    typeof entity.source === "string"
      ? (byId.get(`og_${entity.source}`) ?? null)
      : null;
  const org = direct ?? fallback;
  if (org === null || org.entitaet !== "organisation") {
    return null;
  }
  return org;
}

export function organisationCoordinates(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): { lat: number; lon: number } | null {
  const org = resolveOrganisation(entity, byId);
  if (org === null || !isFiniteNumber(org.lat) || !isFiniteNumber(org.lon)) {
    return null;
  }
  return { lat: org.lat, lon: org.lon };
}

export function organisationPlace(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): { adresse: string | null; quartier: string | null } | null {
  const org = resolveOrganisation(entity, byId);
  if (org === null) {
    return null;
  }
  const adresse = stringField(org, "adresse");
  const quartier = stringField(org, "quartier");
  if (adresse === null && quartier === null) {
    return null;
  }
  return { adresse, quartier };
}
