import { organisationPlace } from "../geo/organisation";
import type { JoinedEntity } from "../types";
import { slugOf, stringField, titelDe } from "./accessors";
import { formatWallDateLong } from "./format";
import { canonicalUrl, entityPath, type RoutedType } from "./paths";
import { indexById, resolveRef } from "./related";
import { treffpunktDetails } from "./treffpunkt-model";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function entityCanonical(
  type: RoutedType,
  entity: JoinedEntity,
  base: string,
  site: string | null,
): string {
  return canonicalUrl(entityPath(type, slugOf(entity), base), site);
}

function eventLocation(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
  site: string | null,
): Record<string, unknown> | null {
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt !== null && treffpunkt.entitaet === "treffpunkt") {
    // Google needs the address on the Event itself, not behind the @id.
    const place: Record<string, unknown> = {
      "@type": "Place",
      "@id": entityCanonical("treffpunkt", treffpunkt, base, site),
      name: titelDe(treffpunkt),
    };
    const adresse =
      stringField(treffpunkt, "adresse") ?? stringField(entity, "adresse");
    if (adresse !== null) {
      place.address = adresse;
    }
    if (isFiniteNumber(treffpunkt.lat) && isFiniteNumber(treffpunkt.lon)) {
      place.geo = {
        "@type": "GeoCoordinates",
        latitude: treffpunkt.lat,
        longitude: treffpunkt.lon,
      };
    }
    return place;
  }

  const adresse = stringField(entity, "adresse");
  if (adresse !== null) {
    return { "@type": "Place", address: adresse };
  }

  const viaOrg = organisationPlace(entity, byId);
  if (viaOrg?.adresse !== null && viaOrg?.adresse !== undefined) {
    return { "@type": "Place", address: viaOrg.adresse };
  }

  const web = stringField(entity, "weblokalisierung");
  if (web !== null) {
    return { "@type": "VirtualLocation", url: web };
  }

  const org = resolveRef(entity.organisation_id, byId);
  if (org !== null) {
    const name = stringField(org, "name");
    if (name !== null) {
      return { "@type": "Place", name };
    }
  }

  return null;
}

function organizerFromOrg(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): Record<string, unknown> | null {
  const org = resolveRef(entity.organisation_id, byId);
  if (org === null) {
    return null;
  }
  const name = stringField(org, "name");
  if (name === null) {
    return null;
  }
  const organizer: Record<string, unknown> = {
    "@type": "Organization",
    name,
  };
  const website = stringField(org, "website");
  if (website !== null) {
    organizer.url = website;
  }
  return organizer;
}

/** Serialize JSON-LD for inline `<script>` — escape `<` so `</script>` cannot break out. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function buildJsonLd(input: {
  entity: JoinedEntity;
  entities: JoinedEntity[];
  base: string;
  site: string | null;
  image?: string | null;
  /** Meta description of the page; reused as the item's description. */
  description?: string | null;
}): Record<string, unknown> | null {
  const { entity, entities, base, site } = input;
  const byId = indexById(entities);
  const type = entity.entitaet as RoutedType;
  const id = entityCanonical(type, entity, base, site);

  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@id": id,
    url: id,
    name: titelDe(entity),
  };
  if (input.image != null && input.image !== "") {
    ld.image = input.image;
  }
  if (input.description != null && input.description !== "") {
    ld.description = input.description;
  }

  if (entity.entitaet === "treffpunkt") {
    ld["@type"] = "Place";
    const adresse = stringField(entity, "adresse");
    if (adresse !== null) {
      ld.address = adresse;
    }
    if (isFiniteNumber(entity.lat) && isFiniteNumber(entity.lon)) {
      ld.geo = {
        "@type": "GeoCoordinates",
        latitude: entity.lat,
        longitude: entity.lon,
      };
    }
    const details = treffpunktDetails(entity);
    if (details?.kontakt?.website != null) {
      ld.sameAs = details.kontakt.website.href;
    }
    if (details?.kontakt?.email != null) {
      ld.email = details.kontakt.email.label;
    }
    const firstPhone = details?.kontakt?.telefone.find(
      (entry) => entry.kind === "link",
    );
    if (firstPhone !== undefined && firstPhone.kind === "link") {
      ld.telephone = firstPhone.label;
    }
    return ld;
  }

  if (entity.entitaet === "aktivitaet") {
    const start = typeof entity.start === "string" ? entity.start : null;
    if (start === null || formatWallDateLong(start) === "") {
      return null;
    }
    ld["@type"] = "Event";
    ld.startDate = start;
    if (typeof entity.ende === "string") {
      ld.endDate = entity.ende;
    }
    const location = eventLocation(entity, byId, base, site);
    if (location !== null) {
      ld.location = location;
      ld.eventAttendanceMode =
        location["@type"] === "VirtualLocation"
          ? "https://schema.org/OnlineEventAttendanceMode"
          : "https://schema.org/OfflineEventAttendanceMode";
    }
    const organizer = organizerFromOrg(entity, byId);
    if (organizer !== null) {
      ld.organizer = organizer;
    }
    return ld;
  }

  // ressource (including ressourcenart "wissen")
  ld["@type"] = "Place";
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt !== null && treffpunkt.entitaet === "treffpunkt") {
    ld.containedInPlace = {
      "@id": entityCanonical("treffpunkt", treffpunkt, base, site),
    };
  }
  return ld;
}
