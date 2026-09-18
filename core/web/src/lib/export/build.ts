import { indexById } from "../detail/related";
import { effectiveQuartier } from "../geo/effective";
import type { JoinedEntity } from "../types";
import { buildLizenzTxt } from "./constants";
import { buildTreffpunkteGeojson } from "./geojson";
import { buildCalendarIcs } from "./ics";
import type { KategorieDef, QuartierDef } from "./load-config";

export type ExportGroup = "geojson" | "kalender" | "lizenz";
export type ExportLink = { relPath: string; group: ExportGroup };

function isAktivitaet(entity: JoinedEntity): boolean {
  return entity.entitaet === "aktivitaet";
}

function kategorienOf(entity: JoinedEntity): string[] {
  return Array.isArray(entity.kategorien)
    ? entity.kategorien.filter((k): k is string => typeof k === "string")
    : [];
}

export function exportManifest(
  kategorien: KategorieDef[],
  quartiere: QuartierDef[],
): ExportLink[] {
  const links: ExportLink[] = [
    { relPath: "export/treffpunkte.geojson", group: "geojson" },
  ];
  links.push({ relPath: "export/aktivitaeten.ics", group: "kalender" });
  for (const q of quartiere) {
    links.push({ relPath: `export/quartier/${q.slug}.ics`, group: "kalender" });
  }
  for (const k of kategorien) {
    links.push({ relPath: `export/kategorie/${k.key}.ics`, group: "kalender" });
  }
  links.push({ relPath: "export/lizenz.txt", group: "lizenz" });
  return links;
}

export function exportHref(base: string, relPath: string): string {
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return `${prefix}${relPath}`;
}

export function buildExports(input: {
  entities: JoinedEntity[];
  kategorien: KategorieDef[];
  quartiere: QuartierDef[];
}): Map<string, string> {
  const { entities, kategorien, quartiere } = input;
  const aktivitaeten = entities.filter(isAktivitaet);
  const byId = indexById(entities);
  const files = new Map<string, string>();
  files.set("export/treffpunkte.geojson", buildTreffpunkteGeojson(entities));
  files.set(
    "export/aktivitaeten.ics",
    buildCalendarIcs(aktivitaeten, "Aktivitäten", byId),
  );
  for (const q of quartiere) {
    const slice = aktivitaeten.filter(
      (entity) => effectiveQuartier(entity, byId) === q.name,
    );
    files.set(
      `export/quartier/${q.slug}.ics`,
      buildCalendarIcs(slice, q.name, byId),
    );
  }
  for (const k of kategorien) {
    const slice = aktivitaeten.filter((e) => kategorienOf(e).includes(k.key));
    files.set(
      `export/kategorie/${k.key}.ics`,
      buildCalendarIcs(slice, k.labelDe, byId),
    );
  }
  files.set("export/lizenz.txt", buildLizenzTxt());
  return files;
}
