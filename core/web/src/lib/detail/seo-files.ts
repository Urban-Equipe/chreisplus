import { agendaLocs } from "../agenda/sitemap";
import { basePrefix } from "../base-prefix";
import { exportHref } from "../export/build";
import type { KategorieDef, QuartierDef } from "../export/load-config";
import { fussLocs } from "../fuss/sitemap";
import { karteLocs } from "../karte/sitemap";
import { kreisLandingLocs } from "../kreis/landing";
import { listLocs } from "../liste/sitemap";
import { meldungLocs } from "../meldung/sitemap";
import { sucheLocs } from "../suche/sitemap";
import type { JoinedEntity } from "../types";
import { resolveNow } from "../zeit/now";
import { slugOf } from "./accessors";
import { canonicalUrl, entityPath, type RoutedType } from "./paths";

// Ressourcen are left out: their URL only forwards to their own website.
const ROUTED_TYPES = new Set<RoutedType>(["treffpunkt", "aktivitaet"]);

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function entityLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
): string[] {
  return entities
    .filter((e) => ROUTED_TYPES.has(e.entitaet as RoutedType))
    .map((e) => ({
      type: e.entitaet as RoutedType,
      slug: slugOf(e),
    }))
    .sort(
      (a, b) => a.type.localeCompare(b.type) || a.slug.localeCompare(b.slug),
    )
    .map(({ type, slug }) => canonicalUrl(entityPath(type, slug, base), site));
}

export function buildSeoFiles(input: {
  entities: JoinedEntity[];
  base: string;
  site: string | null;
  kategorien: KategorieDef[];
  quartiere: QuartierDef[];
  now?: Date;
}): Map<string, string> {
  const { entities, base, site, kategorien, quartiere } = input;
  const prefix = basePrefix(base);
  const now = input.now ?? resolveNow();

  const locs: string[] = [
    canonicalUrl(`${prefix}de/`, site),
    ...listLocs(entities, base, site, kategorien, quartiere, now),
    ...karteLocs(entities, base, site, kategorien, quartiere, now),
    ...agendaLocs(entities, base, site, now),
    ...kreisLandingLocs(entities, base, site, quartiere),
    ...sucheLocs(base, site),
    ...meldungLocs(base, site),
    ...fussLocs(base, site),
    ...entityLocs(entities, base, site),
    canonicalUrl(exportHref(base, "export/treffpunkte.geojson"), site),
    canonicalUrl(exportHref(base, "export/aktivitaeten.ics"), site),
    canonicalUrl(exportHref(base, "export/lizenz.txt"), site),
  ];

  const sitemap = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...locs.map((loc) => `  <url><loc>${escapeXml(loc)}</loc></url>`),
    `</urlset>`,
    ``,
  ].join("\n");

  const sitemapUrl = canonicalUrl(`${prefix}sitemap.xml`, site);
  const robots = [
    "User-agent: *",
    "Allow: /",
    "",
    `Sitemap: ${sitemapUrl}`,
    "",
  ].join("\n");

  return new Map([
    ["sitemap.xml", sitemap],
    ["robots.txt", robots],
  ]);
}
