import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  assertNoClientJs,
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mini,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

let instanceDir = "";

describe("Kreis landing SSR", { timeout: BUILD_TEST_TIMEOUT * 3 }, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    instanceDir = mkdtempSync(join(tmpdir(), "chreisplus-kreis-"));
    cpSync(mini, instanceDir, { recursive: true });
    const geoPath = join(instanceDir, "geo", "quartiere.geojson");
    const geo = JSON.parse(readFileSync(geoPath, "utf8")) as {
      features: unknown[];
    };
    geo.features.push({
      type: "Feature",
      properties: { name: "Leer", kreis: 2 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [8.5, 47.3],
            [8.51, 47.3],
            [8.51, 47.31],
            [8.5, 47.31],
            [8.5, 47.3],
          ],
        ],
      },
    });
    writeFileSync(geoPath, `${JSON.stringify(geo)}\n`);
    build(instanceDir);
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: instanceDir,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00",
    });
    origin = server.origin;
    close = server.close;
  });

  afterAll(async () => {
    await close?.();
    if (instanceDir !== "") {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });

  it("renders Kreis 1 with both sections and the Kreis links", async () => {
    const response = await fetchSsr(origin, "/de/kreis/1/");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const html = await response.text();
    expect(html).toContain("<h1>Kreis 1</h1>");
    expect(html).toContain("<title>Kreis 1</title>");
    expect(html).toContain("Aktivitäten und Treffpunkte im Kreis 1.");
    expect(html).toContain("Das läuft heute im Kreis 1");
    expect(html).toContain("Warst du schon mal hier?");
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/1/"');
    expect(html).toContain('href="/de/karte/treffpunkt/kreis/1/"');
    expect(html).toContain("Alle anzeigen");
    expect(html).toContain("Stand: 01.09.2026, 10:30");
    expect(html).not.toContain('content="noindex"');
    expect(html).toContain('type="application/ld+json"');
    expect(html).not.toContain('class="filter-bar"');
    expect(html).not.toContain("abo-panel");
    const h2 = [...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map(
      (match) => match[1],
    );
    expect(h2).toEqual([
      "Das läuft heute im Kreis 1",
      "Warst du schon mal hier?",
    ]);
    assertNoClientJs(html);
    expect(existsSync(join(clientDist, "de/kreis/1/index.html"))).toBe(false);
  });

  it("noindexes a known Kreis with no members and omits JSON-LD", async () => {
    const response = await fetchSsr(origin, "/de/kreis/2/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('content="noindex"');
    expect(html).toContain("Keine Einträge.");
    expect(html).not.toContain('type="application/ld+json"');
    expect(html).toContain('href="/de/agenda/aktivitaet/kreis/2/"');
    expect(html).toContain('href="/de/karte/treffpunkt/kreis/2/"');
  });

  it("404s a leading zero and an unknown number", async () => {
    expect((await fetchSsr(origin, "/de/kreis/04/")).status).toBe(404);
    expect((await fetchSsr(origin, "/de/kreis/99/")).status).toBe(404);
  });

  it("renders the city start page and keeps diagnosis at /diagnostics/", async () => {
    const response = await fetchSsr(origin, "/de/");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const html = await response.text();
    expect(html).toContain('<h1 id="start-was">Was läuft im</h1>');
    expect(html).toContain("<title>Was läuft im</title>");
    expect(html).toContain('href="/de/kreis/1/"');
    expect(html).toContain('href="/de/kreis/2/"');
    expect(html).toContain(">Kreis 1<");
    expect(html).toContain(">Kreis 2<");
    expect(html).toContain('href="/de/agenda/aktivitaet/"');
    expect(html).toContain('href="/de/karte/treffpunkt/"');
    expect(html).not.toContain('href="/de/agenda/aktivitaet/kreis/');
    expect(html).not.toContain('href="/de/karte/treffpunkt/kreis/');
    expect(html).toContain("Alle anzeigen");
    expect(html).toContain("Stand: 01.09.2026, 10:30");
    expect(html).not.toContain('class="filter-bar"');
    expect(html).not.toContain("abo-panel");
    const h2 = [...html.matchAll(/<h2\b[^>]*>([^<]*)<\/h2>/g)].map(
      (match) => match[1],
    );
    expect(h2).toEqual(["Das läuft heute", "Warst du schon mal hier?"]);
    assertNoClientJs(html);
    expect(existsSync(join(clientDist, "de/index.html"))).toBe(false);

    const diagnosis = await fetchSsr(origin, "/diagnostics/");
    expect(diagnosis.status).toBe(200);
    const diagnosisHtml = await diagnosis.text();
    expect(diagnosisHtml).toContain("<h1>Diagnose</h1>");
    expect(diagnosisHtml).toContain("Einträge je Entität");
  });
});
