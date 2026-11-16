import { entityPath, type RoutedType } from "../detail/paths";
import { resolveRef } from "../detail/related";
import { organisationCoordinates } from "../geo/organisation";
import { ressourceLinkOrPage } from "../ressource/link";
import type { JoinedEntity } from "../types";

export type MapPin = {
  lat: number;
  lon: number;
  href: string;
  titel: string;
  id: string;
  entitaet: RoutedType;
};

function isRoutedType(value: string): value is RoutedType {
  return (
    value === "treffpunkt" || value === "aktivitaet" || value === "ressource"
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function titelDeOrEmpty(entity: JoinedEntity): string {
  const titel = entity.titel;
  if (
    typeof titel === "object" &&
    titel !== null &&
    "de" in titel &&
    typeof (titel as { de: unknown }).de === "string"
  ) {
    return (titel as { de: string }).de;
  }
  return "";
}

export function slugString(entity: JoinedEntity): string {
  return typeof entity.slug === "string" ? entity.slug : "";
}

function resolveCoordinates(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): { lat: number; lon: number } | null {
  if (isFiniteNumber(entity.lat) && isFiniteNumber(entity.lon)) {
    return { lat: entity.lat, lon: entity.lon };
  }
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt !== null && treffpunkt.entitaet === "treffpunkt") {
    if (isFiniteNumber(treffpunkt.lat) && isFiniteNumber(treffpunkt.lon)) {
      return { lat: treffpunkt.lat, lon: treffpunkt.lon };
    }
    return null;
  }
  return organisationCoordinates(entity, byId);
}

export function resolveMapPin(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): MapPin | null {
  if (!isRoutedType(entity.entitaet)) {
    return null;
  }
  const coords = resolveCoordinates(entity, byId);
  if (coords === null) {
    return null;
  }
  const slug = slugString(entity);
  return {
    lat: coords.lat,
    lon: coords.lon,
    href:
      entity.entitaet === "ressource"
        ? ressourceLinkOrPage(entity, byId, base)
        : entityPath(entity.entitaet, slug, base),
    titel: titelDeOrEmpty(entity),
    id: entity.id,
    entitaet: entity.entitaet,
  };
}
