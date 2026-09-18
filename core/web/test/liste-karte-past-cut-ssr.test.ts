import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mapFeatures,
  mini,
} from "./helpers/build-harness";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

function listHtml(dir: string, acc: string[] = []): string[] {
  if (!existsSync(dir)) {
    return acc;
  }
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      listHtml(path, acc);
    } else if (name === "index.html") {
      acc.push(path);
    }
  }
  return acc;
}

function writeJson(path: string, value: Record<string, unknown>): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writePastCutFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-past-cut-"));
  cpSync(mini, dir, { recursive: true });
  rmSync(join(dir, "data", "aktivitaeten"), { recursive: true, force: true });
  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_morning.json"), {
    external_id: "src-a:morning",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_morning",
    kategorien: ["meet"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    slug: "morning",
    source: "src-a",
    source_url: "https://example.org/morning",
    start: "2026-09-01T09:00:00+02:00",
    ende: "2026-09-01T10:00:00+02:00",
    titel: { de: "Morgenslot" },
    lat: 47.38,
    lon: 8.54,
    weblokalisierung: "https://example.org/morning",
  });
  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_running.json"), {
    external_id: "src-a:running",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_running",
    kategorien: ["meet"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    slug: "running",
    source: "src-a",
    source_url: "https://example.org/running",
    start: "2026-09-01T14:00:00+02:00",
    ende: "2026-09-01T17:00:00+02:00",
    titel: { de: "Nachmittagsslot" },
    lat: 47.39,
    lon: 8.55,
    weblokalisierung: "https://example.org/running",
  });
  return dir;
}

describe("liste/karte past-cut SSR", {
  timeout: BUILD_TEST_TIMEOUT * 3,
}, () => {
  let origin = "";
  let close: (() => Promise<void>) | null = null;
  let instanceDir = "";

  beforeAll(async () => {
    instanceDir = writePastCutFixture();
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

  it("does not snapshot Aktivität or mixed list/map files", () => {
    expect(existsSync(join(clientDist, "de/liste/aktivitaet/index.html"))).toBe(
      false,
    );
    expect(existsSync(join(clientDist, "de/karte/aktivitaet/index.html"))).toBe(
      false,
    );
    const htmlFiles = listHtml(join(clientDist, "de"));
    expect(htmlFiles.some((p) => p.includes("/liste/aktivitaet/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/karte/aktivitaet/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/liste/kategorie/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/karte/kategorie/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/liste/quartier/"))).toBe(false);
    expect(htmlFiles.some((p) => p.includes("/karte/quartier/"))).toBe(false);
    expect(existsSync(join(clientDist, "de/liste/treffpunkt/index.html"))).toBe(
      true,
    );
    expect(existsSync(join(clientDist, "de/karte/treffpunkt/index.html"))).toBe(
      true,
    );
    expect(existsSync(join(clientDist, "de/liste/ressource/index.html"))).toBe(
      true,
    );
  });

  it("hides the morning one-off and keeps the running event at 15:00", async () => {
    const liste = await fetchSsr(origin, "/de/liste/aktivitaet/");
    expect(liste.status).toBe(200);
    expect(liste.headers.get("cache-control")).toMatch(/private, no-store/);
    const listeHtml = await liste.text();
    expect(listeHtml).toContain("Nachmittagsslot");
    expect(listeHtml).not.toContain("Morgenslot");
    expect(listeHtml).toContain('href="/de/aktivitaet/running/"');
    expect(listeHtml).not.toContain('href="/de/aktivitaet/morning/"');

    const karte = await fetchSsr(origin, "/de/karte/aktivitaet/");
    expect(karte.status).toBe(200);
    expect(karte.headers.get("cache-control")).toMatch(/private, no-store/);
    const karteHtml = await karte.text();
    expect(karteHtml).toContain("Nachmittagsslot");
    expect(karteHtml).not.toContain("Morgenslot");
    expect(mapFeatures(karteHtml).map((f) => f.properties.id)).toEqual([
      "ak_running",
    ]);
  });

  it("does not send no-store on Treffpunkt list without zeit", async () => {
    const response = await fetchSsr(origin, "/de/liste/treffpunkt/");
    expect(response.status).toBe(200);
    const header = response.headers.get("cache-control");
    expect(header ?? "").not.toMatch(/no-store/);
  });
});
