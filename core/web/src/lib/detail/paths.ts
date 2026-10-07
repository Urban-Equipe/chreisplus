import { basePrefix } from "../base-prefix";
import type { JoinedEntity } from "../types";
import { slugOf } from "./accessors";

export type RoutedType = "treffpunkt" | "aktivitaet" | "ressource";

export function entityPath(
  type: RoutedType,
  slug: string,
  base: string,
): string {
  return `${basePrefix(base)}de/${type}/${slug}/`;
}

export function activityCalendarPath(slug: string, base: string): string {
  return `${basePrefix(base)}de/kalender/aktivitaet/${slug}/`;
}

export function treffpunktCalendarPath(slug: string, base: string): string {
  return `${basePrefix(base)}de/kalender/treffpunkt/${slug}/`;
}

export function canonicalUrl(path: string, site: string | null): string {
  if (site === null) {
    return path;
  }
  return site + path;
}

export function staticPathsFor(
  type: RoutedType,
  entities: JoinedEntity[],
): {
  params: { slug: string };
  props: { entity: JoinedEntity; entities: JoinedEntity[] };
}[] {
  return entities
    .filter((e) => e.entitaet === type)
    .map((entity) => ({
      params: { slug: slugOf(entity) },
      props: { entity, entities },
    }));
}
