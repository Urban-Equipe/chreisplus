declare namespace GeoJSON {
  type Position = number[];

  interface Point {
    type: "Point";
    coordinates: Position;
  }

  type Geometry = Point;

  type GeoJsonProperties = { [name: string]: unknown } | null;

  interface Feature<G extends Geometry = Geometry, P = GeoJsonProperties> {
    type: "Feature";
    geometry: G;
    properties: P;
  }

  interface FeatureCollection<
    G extends Geometry = Geometry,
    P = GeoJsonProperties,
  > {
    type: "FeatureCollection";
    features: Array<Feature<G, P>>;
  }
}

import { beschreibungDe, stringField } from "../detail/accessors";
import { capBeschreibung } from "../detail/format";
import { entityPath } from "../detail/paths";
import { resolveRef } from "../detail/related";
import { effectiveQuartier } from "../geo/effective";
import { cardImageSrc } from "../liste/card";
import { timeOverlayForOccurrence } from "../liste/time-overlay";
import { shortlink } from "../ressource/link";
import {
  type Bild,
  isLocalImageSrc,
  resolveCardImage,
} from "../theme/resolve-image";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import { occurrences } from "../zeit/occurrences";
import { openRemainingWindow } from "../zeit/windows";
import { getZurichParts } from "../zeit/zurich";
import { resolveMapPin, slugString, titelDeOrEmpty } from "./resolve-pin";

export type MapWann = { tag: string; zeit: string; start: string };

export type OrtKopf = {
  titel: string;
  adresse: string | null;
  quartier: string | null;
  href: string;
};

// Same abbreviations as WEEKDAY_ABBREV in filter/sentence.ts (Mo first), keyed by getZurichParts.
const WEEKDAY_BY_ZURICH: Record<string, string> = {
  Mon: "Mo",
  Tue: "Di",
  Wed: "Mi",
  Thu: "Do",
  Fri: "Fr",
  Sat: "Sa",
  Sun: "So",
};

/** Key of the place a pin belongs to: treffpunkt id, else rounded pin coordinates. */
function ortKey(
  entity: JoinedEntity,
  pin: { lon: number; lat: number },
): string {
  const treffpunktId = entity.treffpunkt_id;
  if (typeof treffpunktId === "string" && treffpunktId.length > 0) {
    return treffpunktId;
  }
  if (entity.entitaet === "treffpunkt") return entity.id;
  return `geo:${pin.lon.toFixed(6)},${pin.lat.toFixed(6)}`;
}

/** Earliest occurrence starting at or after `now`; a running one does not count. */
function nextWann(entity: JoinedEntity, now: Date): MapWann | null {
  let next: { start: Date; ende: Date | null } | null = null;
  for (const occurrence of occurrences(entity, openRemainingWindow(now))) {
    if (occurrence.start.getTime() < now.getTime()) continue;
    if (next === null || occurrence.start.getTime() < next.start.getTime()) {
      next = occurrence;
    }
  }
  if (next === null) return null;
  const parts = getZurichParts(next.start);
  const overlay = timeOverlayForOccurrence(next);
  const abbrev = WEEKDAY_BY_ZURICH[parts.weekday] ?? "";
  return {
    tag: `${abbrev} ${parts.day}.${parts.month}.`,
    zeit:
      overlay.endeVisible === null
        ? overlay.startVisible
        : `${overlay.startVisible}–${overlay.endeVisible}`,
    start: overlay.startIso,
  };
}

function bilderOf(entity: JoinedEntity | null): readonly Bild[] | null {
  if (entity === null || !Array.isArray(entity.bilder)) return null;
  return entity.bilder.filter(
    (bild): bild is Bild =>
      bild !== null && typeof bild === "object" && !Array.isArray(bild),
  );
}

/** Same photo the Eintrags-Karte shows. Null when the card would use the smiley. */
function pinBild(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): string | null {
  if (entity.entitaet === "organisation") return null;
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  const image = resolveCardImage({
    typeKey: entity.entitaet,
    bilder: bilderOf(entity),
    treffpunktBilder:
      treffpunkt?.entitaet === "treffpunkt" ? bilderOf(treffpunkt) : null,
    alt: titelDeOrEmpty(entity),
  });
  if (image.kind !== "url") return null;
  const src = cardImageSrc(image.src, base);
  return src !== null && isLocalImageSrc(src) ? src : null;
}

/** First category. One pin can show one icon. */
export function primaryKategorie(entity: JoinedEntity): string | null {
  if (!Array.isArray(entity.kategorien)) return null;
  for (const key of entity.kategorien) {
    if (typeof key === "string" && key.length > 0) return key;
  }
  return null;
}

function compareEntities(a: JoinedEntity, b: JoinedEntity): number {
  const byEntitaet = String(a.entitaet).localeCompare(String(b.entitaet));
  if (byEntitaet !== 0) {
    return byEntitaet;
  }
  const slugA = typeof a.slug === "string" ? a.slug : "";
  const slugB = typeof b.slug === "string" ? b.slug : "";
  return slugA.localeCompare(slugB);
}

/**
 * The Ressource pin card (spec 2026-11-16-ressourcen-abschnitte §4.4) shows a
 * short text and the host of the website the pin links to.
 */
export function ressourcePinFields(
  entity: JoinedEntity,
  href: string,
): { kurztext?: string; ziel?: string } {
  if (entity.entitaet !== "ressource") return {};
  const text = beschreibungDe(entity);
  const external = /^https?:\/\//.test(href);
  return {
    ...(text === null ? {} : { kurztext: capBeschreibung(text) }),
    ...(external ? { ziel: shortlink(href) } : {}),
  };
}

export function buildMapFeatures(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  base: string,
  now: Date = resolveNow(),
): GeoJSON.FeatureCollection {
  const sorted = [...entities].sort(compareEntities);
  const features: GeoJSON.Feature[] = [];
  for (const entity of sorted) {
    const pin = resolveMapPin(entity, byId, base);
    if (pin === null) {
      continue;
    }
    const kategorie = primaryKategorie(entity);
    const wann =
      entity.entitaet === "aktivitaet" ? nextWann(entity, now) : null;
    const ort = ortKey(entity, pin);
    // A geo ort has no head, so its rows carry what the Ort-Karte shows instead.
    const adresse = ort.startsWith("geo:")
      ? stringField(entity, "adresse")
      : null;
    const quartier = ort.startsWith("geo:")
      ? effectiveQuartier(entity, byId)
      : null;
    const bild = pinBild(entity, byId, base);
    const ressource = ressourcePinFields(entity, pin.href);
    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [pin.lon, pin.lat],
      },
      properties: {
        id: pin.id,
        href: pin.href,
        titel: pin.titel,
        entitaet: pin.entitaet,
        ort,
        ...(adresse === null ? {} : { adresse }),
        ...(quartier === null ? {} : { quartier }),
        ...(wann === null ? {} : { wann }),
        ...(kategorie === null ? {} : { kategorie }),
        ...(bild === null ? {} : { bild }),
        ...ressource,
      },
    });
  }
  return {
    type: "FeatureCollection",
    features,
  };
}

/** One head per treffpunkt ort that at least one pin hangs on. `geo:` orte get none. */
export function buildOrtKoepfe(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  base: string,
): Record<string, OrtKopf> {
  const koepfe: Record<string, OrtKopf> = {};
  for (const entity of entities) {
    const pin = resolveMapPin(entity, byId, base);
    if (pin === null) continue;
    const ort = ortKey(entity, pin);
    if (ort.startsWith("geo:") || ort in koepfe) continue;
    const treffpunkt = resolveRef(ort, byId);
    if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") continue;
    koepfe[ort] = {
      titel: titelDeOrEmpty(treffpunkt),
      adresse: stringField(treffpunkt, "adresse"),
      quartier: effectiveQuartier(treffpunkt, byId),
      href: entityPath("treffpunkt", slugString(treffpunkt), base),
    };
  }
  return koepfe;
}
