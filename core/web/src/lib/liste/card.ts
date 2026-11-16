import {
  beschreibungDe,
  slugOf,
  stringField,
  titelDe,
} from "../detail/accessors";
import { type BildNachweis, bildNachweis } from "../detail/bild-nachweis";
import {
  capBeschreibung,
  formatWallClock,
  quelleLinkText,
} from "../detail/format";
import { entityPath } from "../detail/paths";
import { publicQuelleHref } from "../detail/quelle-href";
import { indexById, resolveRef } from "../detail/related";
import type { QuartierDef } from "../export/load-config";
import { toggleKategorie } from "../filter/hrefs";
import { filterPagePath } from "../filter/paths";
import type { FilterState } from "../filter/state";
import { effectiveQuartier } from "../geo/effective";
import { organisationPlace } from "../geo/organisation";
import { ENTITY_MEDIA_PREFIX, entityMediaUrl } from "../media-url";
import { themeAssetUrl } from "../theme/asset-url";
import {
  attributingBild,
  type Bild,
  type CardImage,
  type ImageResolutionContext,
  isLocalImageSrc,
  resolveCardImage,
} from "../theme/resolve-image";
import type { EntityTypeKey } from "../theme/types";
import type { JoinedEntity } from "../types";
import { type ListType, TYPE_LABEL } from "./constants";

export type PlaceView =
  | { kind: "treffpunkt"; href: string; label: string }
  | { kind: "address"; adresse: string | null; quartier: string | null }
  | { kind: "web"; url: string }
  | { kind: "org"; name: string };

export type CardCategory = { key: string; label: string; href: string | null };

export type CardModel = {
  id: string;
  typeKey: EntityTypeKey;
  typeLabel: string;
  title: string;
  /** Detail page, or for a Ressource its own website (null when it has none). */
  href: string | null;
  /** True when `href` leaves the site (Ressourcen). */
  external: boolean;
  image: CardImage;
  imageNachweis: BildNachweis | null;
  illustrationSrc: string | null;
  beschreibung: string | null;
  categories: CardCategory[];
  quelleHref: string | null;
  quelleText: string | null;
  quartier: string | null;
  place: PlaceView | null;
  times: { iso: string; visible: string }[];
  wiederholung: string | null;
};

export type CardThemeAssets = {
  icons: Readonly<Record<string, string>>;
  fallbacks: Readonly<Record<string, string>>;
  illustrations?: Readonly<Record<string, readonly string[]>>;
};

const EMPTY_THEME_ASSETS: CardThemeAssets = {
  icons: {},
  fallbacks: {},
  illustrations: {},
};

export function cardImageSrc(src: string, base: string): string | null {
  if (src.startsWith(ENTITY_MEDIA_PREFIX)) {
    return entityMediaUrl(src, base);
  }
  return themeAssetUrl(src, base);
}

export function resolveConfiguredIconSrc(
  configuredPath: string | undefined,
  base: string,
): string | null {
  if (configuredPath === undefined) {
    return null;
  }
  const url = themeAssetUrl(configuredPath, base);
  return isLocalImageSrc(url) ? url : null;
}

function stableHash(entityId: string): number {
  let hash = 0;
  for (let index = 0; index < entityId.length; index++) {
    hash = (Math.imul(hash, 31) + entityId.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/** Stable pick when a category ships more than one line drawing. */
export function pickIllustrationPath(
  paths: readonly string[] | undefined,
  entityId: string,
): string | undefined {
  if (paths === undefined || paths.length === 0) {
    return undefined;
  }
  if (paths.length === 1) {
    return paths[0];
  }
  return paths[stableHash(entityId) % paths.length];
}

/** One of two circle layouts, stable for an entity. */
export function cardCircleLayout(entityId: string): "a" | "b" {
  return stableHash(entityId) % 2 === 0 ? "a" : "b";
}

function bilderOf(entity: JoinedEntity | null): readonly Bild[] | null {
  if (entity === null || !Array.isArray(entity.bilder)) {
    return null;
  }
  return entity.bilder.filter(
    (bild): bild is Bild =>
      bild !== null && typeof bild === "object" && !Array.isArray(bild),
  );
}

function resolveTreffpunkt(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): PlaceView | null {
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") {
    return null;
  }
  return {
    kind: "treffpunkt",
    href: entityPath("treffpunkt", slugOf(treffpunkt), base),
    label: titelDe(treffpunkt),
  };
}

function placeFor(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): PlaceView | null {
  const type = entity.entitaet as ListType;

  if (type === "treffpunkt") {
    const adresse = stringField(entity, "adresse");
    const quartier = stringField(entity, "quartier");
    if (adresse === null && quartier === null) {
      return null;
    }
    return { kind: "address", adresse, quartier };
  }

  if (type === "ressource") {
    return resolveTreffpunkt(entity, byId, base);
  }

  // aktivitaet — first match
  const viaTreffpunkt = resolveTreffpunkt(entity, byId, base);
  if (viaTreffpunkt !== null) {
    return viaTreffpunkt;
  }
  const adresse = stringField(entity, "adresse");
  const quartier = stringField(entity, "quartier");
  if (adresse !== null || quartier !== null) {
    return { kind: "address", adresse, quartier };
  }
  const viaOrg = organisationPlace(entity, byId);
  if (viaOrg !== null) {
    return {
      kind: "address",
      adresse: viaOrg.adresse,
      quartier: viaOrg.quartier,
    };
  }
  const weblokalisierung = stringField(entity, "weblokalisierung");
  if (weblokalisierung !== null) {
    return { kind: "web", url: weblokalisierung };
  }
  const org = resolveRef(entity.organisation_id, byId);
  const orgName = org !== null ? stringField(org, "name") : null;
  if (orgName !== null) {
    return { kind: "org", name: orgName };
  }
  return null;
}

function timesFor(entity: JoinedEntity): { iso: string; visible: string }[] {
  const times: { iso: string; visible: string }[] = [];
  for (const key of ["start", "ende"] as const) {
    const iso = stringField(entity, key);
    if (iso === null) {
      continue;
    }
    const visible = formatWallClock(iso);
    if (visible.length === 0) {
      continue;
    }
    times.push({ iso, visible });
  }
  return times;
}

export function cardModel(
  entity: JoinedEntity,
  entities: JoinedEntity[],
  labelByKey: Map<string, string>,
  base: string,
  filter: FilterState | null = null,
  themeAssets: CardThemeAssets = EMPTY_THEME_ASSETS,
  imageContext: ImageResolutionContext = "card",
  _quartiere: readonly QuartierDef[] = [],
): CardModel {
  const type = entity.entitaet as ListType;
  const byId = indexById(entities);
  const quartier = effectiveQuartier(entity, byId);
  const rawBeschreibung = beschreibungDe(entity);
  const quelleHref = publicQuelleHref(entity, byId);
  const external = type === "ressource";
  const raw = entity.kategorien;
  const keys = Array.isArray(raw)
    ? raw.filter((k): k is string => typeof k === "string")
    : [];
  const primaryKategorie = keys[0] ?? null;
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  const treffpunktEntity =
    treffpunkt?.entitaet === "treffpunkt" ? treffpunkt : null;
  const resolvedImage = resolveCardImage({
    typeKey: type,
    bilder: bilderOf(entity),
    treffpunktBilder: bilderOf(treffpunktEntity),
    primaryKategorie,
    fallbacks: themeAssets.fallbacks,
    alt: titelDe(entity),
    context: imageContext,
  });
  let image: CardImage = resolvedImage;
  if (resolvedImage.kind === "url") {
    const src = cardImageSrc(resolvedImage.src, base);
    image =
      src === null
        ? imageContext === "detail"
          ? { kind: "none" }
          : { kind: "tint" }
        : { ...resolvedImage, src };
  }
  const categories: CardCategory[] = keys.map((key) => {
    const label = labelByKey.get(key) ?? key;
    if (!labelByKey.has(key) || filter?.kategorien.includes(key)) {
      return { key, label, href: null };
    }
    if (filter !== null) {
      const next = toggleKategorie(filter, key);
      return { key, label, href: filterPagePath(next, base) };
    }
    return {
      key,
      label,
      href: filterPagePath(
        {
          typ: type,
          kategorien: [key],
          quartier: null,
          kreis: null,
          zeit: null,
          page: 1,
        },
        base,
      ),
    };
  });
  const illustrationKey =
    imageContext === "detail" && image.kind === "tint"
      ? keys.find((key) => (themeAssets.illustrations?.[key]?.length ?? 0) > 0)
      : undefined;
  const illustrationSrc =
    illustrationKey === undefined
      ? null
      : resolveConfiguredIconSrc(
          pickIllustrationPath(
            themeAssets.illustrations?.[illustrationKey],
            entity.id,
          ),
          base,
        );
  const imageNachweis =
    imageContext === "detail" && image.kind === "url"
      ? bildNachweis(
          attributingBild({
            typeKey: type,
            bilder: bilderOf(entity),
            treffpunktBilder: bilderOf(treffpunktEntity),
            primaryKategorie,
            fallbacks: themeAssets.fallbacks,
            alt: titelDe(entity),
            context: imageContext,
          }),
        )
      : null;

  return {
    id: entity.id,
    typeKey: type,
    typeLabel: TYPE_LABEL[type],
    title: titelDe(entity),
    href: external ? quelleHref : entityPath(type, slugOf(entity), base),
    external,
    image,
    imageNachweis,
    illustrationSrc,
    beschreibung:
      rawBeschreibung === null ? null : capBeschreibung(rawBeschreibung),
    categories,
    quelleHref,
    quelleText: quelleHref === null ? null : quelleLinkText(quelleHref),
    quartier,
    place: placeFor(entity, byId, base),
    times: timesFor(entity),
    wiederholung: stringField(entity, "wiederholung"),
  };
}
