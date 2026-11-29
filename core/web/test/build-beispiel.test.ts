import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  globJson,
  mapFeatures,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

const beispiel = process.env.CHREISPLUS_BEISPIEL_BUILD;

describe.skipIf(!beispiel)(
  "beispiel-stadt diagnosis",
  { timeout: 120_000 },
  () => {
    it("matches glob inventory and the last run-report", async () => {
      build(beispiel as string);
      const html = readFileSync(
        join(clientDist, "diagnostics", "index.html"),
        "utf8",
      );
      const dataDir = join(beispiel as string, "data");
      const files = globJson(dataDir);
      expect(files.length).toBeGreaterThan(0);
      const byFolder: Record<string, number> = {
        treffpunkte: 0,
        aktivitaeten: 0,
        ressourcen: 0,
        organisationen: 0,
      };
      const bySource: Record<string, number> = {};
      for (const path of files) {
        const folder = path.slice(dataDir.length + 1).split("/")[0];
        byFolder[folder] = (byFolder[folder] ?? 0) + 1;
        const doc = JSON.parse(readFileSync(path, "utf8")) as {
          source: string;
        };
        bySource[doc.source] = (bySource[doc.source] ?? 0) + 1;
      }
      expect(html).toMatch(
        new RegExp(`Treffpunkt[\\s\\S]*?>${byFolder.treffpunkte}<`),
      );
      expect(html).toMatch(
        new RegExp(`Aktivität[\\s\\S]*?>${byFolder.aktivitaeten}<`),
      );
      expect(html).toMatch(
        new RegExp(`Ressource[\\s\\S]*?>${byFolder.ressourcen}<`),
      );
      expect(html).toMatch(
        new RegExp(`Organisation[\\s\\S]*?>${byFolder.organisationen}<`),
      );
      const sourceId = Object.keys(bySource).sort()[0];
      expect(sourceId).toBeTruthy();
      expect(html).toContain(sourceId);
      expect(html).toMatch(
        new RegExp(`${sourceId}[\\s\\S]*?>${bySource[sourceId]}<`),
      );
      const report = JSON.parse(
        readFileSync(
          join(beispiel as string, "state", "run-report.json"),
          "utf8",
        ),
      ) as { new: number; changed: number; removed: number };
      expect(html).toContain(`>${report.new}<`);
      expect(html).toContain(`>${report.changed}<`);
      expect(html).toContain(`>${report.removed}<`);
      expect(html).toMatch(/last_seen gesetzt: \d+ von \d+ \(fehlend: \d+\)/);
      expect(html).not.toMatch(/von\d+\(fehlend:/);

      const nullpunktHtml = readFileSync(
        join(clientDist, "de/treffpunkt/nullpunkt-d989c64a/index.html"),
        "utf8",
      );
      // B2 source row: "Stand … | Quelle <link>" (spec 2026-11-11 §3.5).
      expect(nullpunktHtml).toMatch(
        /class="detail-quellen__stand">[\s\S]*?<span aria-hidden="true">\|<\/span> Quelle <a class="marker-link" href="https:\/\/example\.org" target="_blank" rel="noopener noreferrer">example\.org<\/a>/,
      );
      expect(nullpunktHtml).not.toContain("file:treffpunkte.json");
      const nullpunktKorrektur = nullpunktHtml.slice(
        nullpunktHtml.indexOf("Stimmt etwas nicht?"),
        nullpunktHtml.indexOf('<form class="meldung-form"'),
      );
      expect(nullpunktKorrektur).toMatch(
        /Quelle: <a class="marker-link" href="https:\/\/example\.org" target="_blank" rel="noopener noreferrer">orte<\/a>/,
      );
      expect(nullpunktKorrektur).not.toMatch(/Quelle:<a/);

      const exportDir = join(clientDist, "export");
      expect(existsSync(join(exportDir, "treffpunkte.geojson"))).toBe(true);
      expect(existsSync(join(exportDir, "aktivitaeten.ics"))).toBe(true);
      const ics = readFileSync(join(exportDir, "aktivitaeten.ics"), "utf8");
      expect(ics).toContain("URL:https://example.org/ping");
      expect(ics).not.toContain("file:kalender.ics");
      expect(existsSync(join(exportDir, "lizenz.txt"))).toBe(true);
      expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(
        true,
      );
      expect(existsSync(join(exportDir, "kategorie", "food.ics"))).toBe(true);
      expect(existsSync(join(exportDir, "kategorie", "make.ics"))).toBe(true);
      expect(existsSync(join(exportDir, "kategorie", "meet.ics"))).toBe(true);
      const geo = JSON.parse(
        readFileSync(join(exportDir, "treffpunkte.geojson"), "utf8"),
      ) as {
        features: { geometry: { coordinates: number[] } }[];
      };
      const treffpunktFiles = globJson(
        join(beispiel as string, "data", "treffpunkte"),
      );
      let withCoords = 0;
      for (const path of treffpunktFiles) {
        const doc = JSON.parse(readFileSync(path, "utf8")) as {
          lat?: unknown;
          lon?: unknown;
        };
        if (typeof doc.lat === "number" && typeof doc.lon === "number") {
          withCoords += 1;
        }
      }
      expect(geo.features.length).toBe(withCoords);
      expect(html).toContain('href="/export/aktivitaeten.ics"');

      const folderToType: Record<string, string> = {
        treffpunkte: "treffpunkt",
        aktivitaeten: "aktivitaet",
        ressourcen: "ressource",
      };
      let detailCount = 0;
      for (const [folder, type] of Object.entries(folderToType)) {
        for (const path of globJson(join(dataDir, folder))) {
          const doc = JSON.parse(readFileSync(path, "utf8")) as {
            slug: string;
          };
          expect(
            existsSync(join(clientDist, "de", type, doc.slug, "index.html")),
          ).toBe(true);
          // Ressource pages only forward to the website: not in the sitemap.
          if (type !== "ressource") {
            detailCount += 1;
          }
        }
      }
      const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
      const detailLocs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].filter(
        (m) => /\/de\/(treffpunkt|aktivitaet|ressource)\//.test(m[1]),
      );
      expect(detailLocs.length).toBe(detailCount);
      expect(sitemap).not.toContain("/de/ressource/");

      expect(existsSync(join(clientDist, "de/liste/index.html"))).toBe(true);
      const quartiereGeo = JSON.parse(
        readFileSync(
          join(beispiel as string, "geo", "quartiere.geojson"),
          "utf8",
        ),
      ) as { features: { properties: { kreis?: number } }[] };
      const n = quartiereGeo.features
        .map((f) => f.properties.kreis)
        .find((v) => v != null);
      expect(n).toEqual(expect.any(Number));
      const server = await startSsrServer({
        CHREISPLUS_INSTANCE: beispiel as string,
        CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
        CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      });
      try {
        const kreisListePath = join(
          clientDist,
          `de/liste/kreis/${n}/index.html`,
        );
        if (existsSync(kreisListePath)) {
          expect(existsSync(kreisListePath)).toBe(true);
        } else {
          const kreisResponse = await fetchSsr(
            server.origin,
            `/de/liste/kreis/${n}/`,
          );
          expect(kreisResponse.status).toBe(200);
          const kreisHtml = await kreisResponse.text();
          if (kreisHtml.includes("Keine Einträge.")) {
            expect(kreisHtml).toContain('content="noindex"');
          } else {
            expect(kreisHtml).toContain('class="entry-card"');
          }
        }
        for (const type of ["treffpunkt", "aktivitaet", "ressource"]) {
          let listHtml: string;
          if (type === "aktivitaet") {
            const response = await fetchSsr(
              server.origin,
              `/de/liste/${type}/`,
            );
            expect(response.status).toBe(200);
            listHtml = await response.text();
          } else {
            listHtml = readFileSync(
              join(clientDist, "de/liste", type, "index.html"),
              "utf8",
            );
          }
          expect(listHtml.length).toBeGreaterThan(0);
          for (const m of listHtml.matchAll(
            /href="(\/de\/(?:treffpunkt|aktivitaet|ressource)\/[^"]+)"/g,
          )) {
            const parts = m[1].split("/").filter(Boolean);
            const file = join(clientDist, ...parts, "index.html");
            expect(existsSync(file)).toBe(true);
          }
        }

        const katYml = readFileSync(
          join(beispiel as string, "kategorien.yml"),
          "utf8",
        );
        const katKeys = [...katYml.matchAll(/^([a-z0-9_-]+):/gm)].map(
          (m) => m[1],
        );
        const usedKeys = new Set<string>();
        for (const path of files) {
          const doc = JSON.parse(readFileSync(path, "utf8")) as {
            kategorien?: string[];
          };
          for (const key of doc.kategorien ?? []) {
            usedKeys.add(key);
          }
        }
        const hitKey = katKeys.find((key) => usedKeys.has(key));
        expect(hitKey).toBeTruthy();
        expect(
          existsSync(
            join(
              clientDist,
              "de/liste/kategorie",
              hitKey as string,
              "index.html",
            ),
          ),
        ).toBe(false);
        expect(
          existsSync(join(clientDist, "de/liste/kategorie/food/index.html")),
        ).toBe(false);
        const filteredResponse = await fetchSsr(
          server.origin,
          `/de/liste/kategorie/${hitKey}/`,
        );
        expect(filteredResponse.status).toBe(200);
        const filtered = await filteredResponse.text();
        for (const m of filtered.matchAll(
          /href="(\/de\/(?:treffpunkt|aktivitaet|ressource)\/[^"]+)"/g,
        )) {
          const parts = m[1].split("/").filter(Boolean);
          expect(existsSync(join(clientDist, ...parts, "index.html"))).toBe(
            true,
          );
        }
      } finally {
        await server.close();
      }

      const mapHtml = readFileSync(
        join(clientDist, "de/karte/treffpunkt/index.html"),
        "utf8",
      );
      expect(mapHtml.length).toBeGreaterThan(0);
      for (const feature of mapFeatures(mapHtml)) {
        expect(feature.properties.href).toMatch(/^\/de\/treffpunkt\/[^/]+\/$/);
        const parts = feature.properties.href.split("/").filter(Boolean);
        expect(existsSync(join(clientDist, ...parts, "index.html"))).toBe(true);
      }

      const quellenHtml = readFileSync(
        join(clientDist, "de", "quellen", "index.html"),
        "utf8",
      );
      expect(quellenHtml).toContain("<h1>Quellenverzeichnis</h1>");
      expect(quellenHtml).toContain(
        "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
      );
      expect(quellenHtml).not.toContain(
        "Zurzeit sind keine aktiven Quellen eingetragen.",
      );
      expect(quellenHtml).not.toContain("Stand unbekannt");
      const introAt = quellenHtml.indexOf(
        "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
      );
      const detailsAt = quellenHtml.indexOf('id="organisation-eintragen"');
      const listAt = quellenHtml.indexOf('<ul class="quellen-liste">');
      expect(detailsAt).toBeGreaterThan(introAt);
      expect(listAt).toBeGreaterThan(detailsAt);
      expect(quellenHtml).toContain('name="typ" value="organisation"');
      expect(quellenHtml).not.toMatch(
        /<details[^>]*id="organisation-eintragen"[^>]*\sopen/,
      );
      const articles = quellenHtml.match(/<article\b/g) ?? [];
      expect(articles.length).toBeGreaterThan(1);
      const headings = [...quellenHtml.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map(
        (m) => m[1].replace(/<[^>]+>/g, ""),
      );
      expect(headings.filter((h) => h === "Test Org")).toHaveLength(1);
      expect(quellenHtml).toContain("Test Orte");
      expect(quellenHtml).toContain("Test Programm");
      const listStart = quellenHtml.indexOf('<ul class="quellen-liste">');
      const fussStart = quellenHtml.indexOf("<footer");
      const listEnd = quellenHtml.lastIndexOf("</ul>", fussStart);
      const cardList = quellenHtml.slice(listStart, listEnd + "</ul>".length);
      expect(cardList).toContain("Test Org");
      expect(cardList).not.toMatch(
        /\b(ics|rss|jsonld|rest|crawl|geojson|manuell)\b/,
      );
      expect(cardList).not.toMatch(
        /\b(cc0|cc-by|cc-by-sa|proprietaer|unklar)\b/,
      );
      expect(cardList).not.toContain("file:");
      expect(cardList).not.toContain('href="file:');
    });
  },
);
