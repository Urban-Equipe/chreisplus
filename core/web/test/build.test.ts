import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const mini = fileURLToPath(new URL("./fixtures/mini-instance", import.meta.url));
const invalid = fileURLToPath(new URL("./fixtures/invalid-instance", import.meta.url));

function globJson(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const names = readdirSync(dir, { recursive: true, encoding: "utf8" });
  return names
    .map((name) => join(dir, name))
    .filter((path) => path.endsWith(".json") && statSync(path).isFile())
    .sort();
}

function build(instance: string, extraEnv: NodeJS.ProcessEnv = {}) {
  return execFileSync("npx", ["astro", "build"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      ...extraEnv,
    },
    encoding: "utf8",
  });
}

describe("astro build", () => {
  it("writes /de/ diagnosis HTML for the mini-instance", () => {
    build(mini);
    const html = readFileSync(join(webRoot, "dist", "de", "index.html"), "utf8");
    expect(html).toContain('lang="de"');
    expect(html).toContain("Einträge je Entität");
    expect(html).toMatch(/Treffpunkt[\s\S]*?>1</);
    expect(html).toMatch(/new[\s\S]*?>3</);
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toMatch(/<script[^>]+src="https:\/\//);

    expect(html).toContain(">Exporte<");
    expect(html).toContain('href="/export/treffpunkte.geojson"');
    expect(html).toContain('href="/export/aktivitaeten.ics"');
    expect(html).toContain('href="/export/quartier/testquartier.ics"');
    expect(html).toContain('href="/export/kategorie/food.ics"');
    expect(html).toContain('href="/export/lizenz.txt"');
    expect(html).not.toContain('href="/export/aktivitaeten.ics/"');

    const exportDir = join(webRoot, "dist", "export");
    expect(existsSync(join(exportDir, "treffpunkte.geojson"))).toBe(true);
    expect(existsSync(join(exportDir, "aktivitaeten.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "lizenz.txt"))).toBe(true);
    expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(true);
    expect(statSync(join(exportDir, "aktivitaeten.ics")).isFile()).toBe(true);

    const ics = readFileSync(join(exportDir, "aktivitaeten.ics"), "utf8");
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("Europe/Zurich");

    const names = readdirSync(exportDir, { recursive: true, encoding: "utf8" });
    expect(names.some((n) => /\.(png|jpe?g|webp|gif)$/i.test(n))).toBe(false);
    for (const name of names) {
      const path = join(exportDir, name);
      if (statSync(path).isFile()) {
        expect(readFileSync(path, "utf8")).not.toContain("data:image");
      }
    }
  });

  it("fails on invalid-instance", () => {
    expect(() => build(invalid)).toThrow();
  });

  it("fails when CHREISPLUS_INSTANCE is unset", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" };
    delete env.CHREISPLUS_INSTANCE;
    expect(() =>
      execFileSync("npx", ["astro", "build"], {
        cwd: webRoot,
        env,
        encoding: "utf8",
      }),
    ).toThrow();
  });
});

const beispiel = process.env.CHREISPLUS_BEISPIEL_BUILD;

describe.skipIf(!beispiel)("beispiel-stadt diagnosis", () => {
  it("matches glob inventory and the last run-report", () => {
    build(beispiel as string);
    const html = readFileSync(join(webRoot, "dist", "de", "index.html"), "utf8");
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
      const doc = JSON.parse(readFileSync(path, "utf8")) as { source: string };
      bySource[doc.source] = (bySource[doc.source] ?? 0) + 1;
    }
    expect(html).toMatch(new RegExp(`Treffpunkt[\\s\\S]*?>${byFolder.treffpunkte}<`));
    expect(html).toMatch(new RegExp(`Aktivität[\\s\\S]*?>${byFolder.aktivitaeten}<`));
    expect(html).toMatch(new RegExp(`Ressource[\\s\\S]*?>${byFolder.ressourcen}<`));
    expect(html).toMatch(new RegExp(`Organisation[\\s\\S]*?>${byFolder.organisationen}<`));
    const sourceId = Object.keys(bySource).sort()[0];
    expect(sourceId).toBeTruthy();
    expect(html).toContain(sourceId);
    expect(html).toMatch(new RegExp(`${sourceId}[\\s\\S]*?>${bySource[sourceId]}<`));
    const report = JSON.parse(
      readFileSync(join(beispiel as string, "state", "run-report.json"), "utf8"),
    ) as { new: number; changed: number; removed: number };
    expect(html).toContain(`>${report.new}<`);
    expect(html).toContain(`>${report.changed}<`);
    expect(html).toContain(`>${report.removed}<`);

    const exportDir = join(webRoot, "dist", "export");
    expect(existsSync(join(exportDir, "treffpunkte.geojson"))).toBe(true);
    expect(existsSync(join(exportDir, "aktivitaeten.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "lizenz.txt"))).toBe(true);
    expect(existsSync(join(exportDir, "quartier", "testquartier.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "food.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "make.ics"))).toBe(true);
    expect(existsSync(join(exportDir, "kategorie", "meet.ics"))).toBe(true);
    const geo = JSON.parse(readFileSync(join(exportDir, "treffpunkte.geojson"), "utf8")) as {
      features: { geometry: { coordinates: number[] } }[];
    };
    const treffpunktFiles = globJson(join(beispiel as string, "data", "treffpunkte"));
    let withCoords = 0;
    for (const path of treffpunktFiles) {
      const doc = JSON.parse(readFileSync(path, "utf8")) as { lat?: unknown; lon?: unknown };
      if (typeof doc.lat === "number" && typeof doc.lon === "number") {
        withCoords += 1;
      }
    }
    expect(geo.features.length).toBe(withCoords);
    expect(html).toContain('href="/export/aktivitaeten.ics"');
  });
});
