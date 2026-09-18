import type { JoinedEntity } from "../types";
import { GEOJSON_LICENSE } from "./constants";

function titelDe(entity: JoinedEntity): string {
  const titel = entity.titel;
  if (
    titel !== null &&
    typeof titel === "object" &&
    "de" in titel &&
    typeof titel.de === "string"
  ) {
    return titel.de;
  }
  return "";
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function buildTreffpunkteGeojson(entities: JoinedEntity[]): string {
  const features = entities
    .filter(
      (e) =>
        e.entitaet === "treffpunkt" &&
        finiteNumber(e.lat) &&
        finiteNumber(e.lon),
    )
    .map((e) => ({
      type: "Feature" as const,
      id: e.id,
      geometry: { type: "Point" as const, coordinates: [e.lon, e.lat] },
      properties: {
        id: e.id,
        slug: e.slug,
        titel: titelDe(e),
        adresse: e.adresse ?? null,
        kategorien: e.kategorien,
        quartier: e.quartier ?? null,
        kreis: e.kreis ?? null,
        ausserhalb_perimeter: e.ausserhalb_perimeter ?? null,
        source: e.source,
        source_url: e.source_url,
        last_seen: e.last_seen,
        lizenz: e.lizenz,
        ...(Array.isArray(e.quellen) && e.quellen.length > 0
          ? { quellen: e.quellen }
          : {}),
      },
    }));
  return `${JSON.stringify({ type: "FeatureCollection", license: GEOJSON_LICENSE, features }, null, 2)}\n`;
}
