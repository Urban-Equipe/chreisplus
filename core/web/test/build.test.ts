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
  });

  it("fails on invalid-instance", () => {
    expect(() => build(invalid)).toThrow();
  });

  it("fails when CHREISPLUS_INSTANCE is unset", () => {
    const env = { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" };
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
    for (const path of files) {
      const folder = path.slice(dataDir.length + 1).split("/")[0];
      byFolder[folder] = (byFolder[folder] ?? 0) + 1;
    }
    expect(html).toContain(`>${byFolder.treffpunkte}<`);
    expect(html).toContain(`>${byFolder.aktivitaeten}<`);
    expect(html).toContain(`>${byFolder.ressourcen}<`);
    expect(html).toContain(`>${byFolder.organisationen}<`);
    const report = JSON.parse(
      readFileSync(join(beispiel as string, "state", "run-report.json"), "utf8"),
    ) as { new: number; changed: number; removed: number };
    expect(html).toContain(`>${report.new}<`);
    expect(html).toContain(`>${report.changed}<`);
    expect(html).toContain(`>${report.removed}<`);
  });
});
