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

import type { JoinedEntity } from "../types";
import { resolveMapPin } from "./resolve-pin";

function compareEntities(a: JoinedEntity, b: JoinedEntity): number {
  const byEntitaet = String(a.entitaet).localeCompare(String(b.entitaet));
  if (byEntitaet !== 0) {
    return byEntitaet;
  }
  const slugA = typeof a.slug === "string" ? a.slug : "";
  const slugB = typeof b.slug === "string" ? b.slug : "";
  return slugA.localeCompare(slugB);
}

export function buildMapFeatures(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  base: string,
): GeoJSON.FeatureCollection {
  const sorted = [...entities].sort(compareEntities);
  const features: GeoJSON.Feature[] = [];
  for (const entity of sorted) {
    const pin = resolveMapPin(entity, byId, base);
    if (pin === null) {
      continue;
    }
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
      },
    });
  }
  return {
    type: "FeatureCollection",
    features,
  };
}
