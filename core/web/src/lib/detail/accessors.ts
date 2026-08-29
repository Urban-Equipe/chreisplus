import type { JoinedEntity } from "../types";

export function titelDe(entity: JoinedEntity): string {
  const titel = entity.titel;
  if (
    typeof titel === "object" &&
    titel !== null &&
    "de" in titel &&
    typeof (titel as { de: unknown }).de === "string"
  ) {
    return (titel as { de: string }).de;
  }
  throw new Error("titel");
}

export function beschreibungDe(entity: JoinedEntity): string | null {
  const beschreibung = entity.beschreibung;
  if (
    typeof beschreibung === "object" &&
    beschreibung !== null &&
    "de" in beschreibung &&
    typeof (beschreibung as { de: unknown }).de === "string"
  ) {
    return (beschreibung as { de: string }).de;
  }
  return null;
}

export function slugOf(entity: JoinedEntity): string {
  const slug = entity.slug;
  if (typeof slug === "string" && slug.length > 0) {
    return slug;
  }
  throw new Error("slug");
}

export function stringField(entity: JoinedEntity, key: string): string | null {
  const value = entity[key];
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  return null;
}
