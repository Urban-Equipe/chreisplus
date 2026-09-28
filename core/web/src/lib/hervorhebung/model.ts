import { beschreibungDe, slugOf, titelDe } from "../detail/accessors";
import { capBeschreibung } from "../detail/format";
import { entityPath, type RoutedType } from "../detail/paths";
import type { KategorieDef } from "../export/load-config";
import { entityMediaUrl } from "../media-url";
import { hasUnsafeAsciiWhitespaceOrControl } from "../theme/resolve-image";
import type { JoinedEntity } from "../types";

export const TIPP = "Tipp";
export const ZUFALLSTREFFER = "Zufallstreffer";

export type HighlightLabel = typeof TIPP | typeof ZUFALLSTREFFER;

export type HighlightChoice = {
  entity: JoinedEntity;
  label: HighlightLabel;
};

export type HighlightCard = {
  id: string;
  href: string;
  title: string;
  category: string | null;
  description: string | null;
  imageSrc: string | null;
  typeKey: RoutedType;
  label: HighlightLabel;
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

function remoteHighlightUrl(src: unknown): string | null {
  if (
    typeof src !== "string" ||
    src.length === 0 ||
    hasUnsafeAsciiWhitespaceOrControl(src)
  ) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.hostname.length === 0
  ) {
    return null;
  }
  return src;
}

function highlightImage(entity: JoinedEntity, base: string): string | null {
  const bilder = entity.bilder;
  if (!Array.isArray(bilder) || bilder.length === 0) {
    return null;
  }
  const first = bilder[0];
  if (first === null || typeof first !== "object") {
    return null;
  }
  const src = (first as { bild_url?: unknown }).bild_url;
  return remoteHighlightUrl(src) ?? entityMediaUrl(src, base);
}

export function hasOwnHighlightImage(entity: JoinedEntity): boolean {
  return highlightImage(entity, "/") !== null;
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
  choices: HighlightChoice[],
  kategorien: KategorieDef[],
  base: string,
): HighlightCard[] {
  return choices.map(({ entity, label }) => {
    const text = beschreibungDe(entity);
    return {
      id: entity.id,
      href: entityPath(routedType(entity), slugOf(entity), base),
      title: titelDe(entity),
      category: categoryLabel(entity, kategorien),
      description: text === null ? null : capBeschreibung(text),
      imageSrc: highlightImage(entity, base),
      typeKey: routedType(entity),
      label,
    };
  });
}
