import { beschreibungDe, slugOf, titelDe } from "../detail/accessors";
import { capBeschreibung } from "../detail/format";
import { entityPath, type RoutedType } from "../detail/paths";
import type { KategorieDef } from "../export/load-config";
import { entityMediaUrl } from "../media-url";
import type { JoinedEntity } from "../types";

export const ZUFALLSTREFFER = "Zufallstreffer";

export type HighlightCard = {
  id: string;
  href: string;
  title: string;
  category: string | null;
  description: string | null;
  imageSrc: string | null;
  typeKey: RoutedType;
};

function categoryLabel(
  entity: JoinedEntity,
  kategorien: KategorieDef[],
): string | null {
  const raw = entity.kategorien;
  if (!Array.isArray(raw)) {
    return null;
  }
  for (const key of raw) {
    if (typeof key !== "string") {
      continue;
    }
    const found = kategorien.find((kategorie) => kategorie.key === key);
    if (found !== undefined) {
      return found.labelDe;
    }
  }
  return null;
}

function ownImage(entity: JoinedEntity, base: string): string | null {
  if (entity.entitaet === "ressource") {
    return null;
  }
  const bilder = entity.bilder;
  if (!Array.isArray(bilder) || bilder.length === 0) {
    return null;
  }
  const first = bilder[0];
  if (first === null || typeof first !== "object") {
    return null;
  }
  return entityMediaUrl((first as { bild_url?: unknown }).bild_url, base);
}

function routedType(entity: JoinedEntity): RoutedType {
  if (
    entity.entitaet === "treffpunkt" ||
    entity.entitaet === "aktivitaet" ||
    entity.entitaet === "ressource"
  ) {
    return entity.entitaet;
  }
  throw new Error(`highlight card for ${entity.entitaet}`);
}

export function highlightCards(
  entities: JoinedEntity[],
  kategorien: KategorieDef[],
  base: string,
): HighlightCard[] {
  return entities.map((entity) => {
    const text = beschreibungDe(entity);
    return {
      id: entity.id,
      href: entityPath(routedType(entity), slugOf(entity), base),
      title: titelDe(entity),
      category: categoryLabel(entity, kategorien),
      description: text === null ? null : capBeschreibung(text),
      imageSrc: ownImage(entity, base),
      typeKey: routedType(entity),
    };
  });
}
