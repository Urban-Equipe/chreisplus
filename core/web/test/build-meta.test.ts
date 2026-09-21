import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_TEST_TIMEOUT,
  build,
  mini,
  webRoot,
} from "./helpers/build-harness";

describe("astro build meta", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("writes build-meta.json to the instance state dir", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-build-meta-"));
    try {
      cpSync(mini, dir, { recursive: true });
      build(dir);
      const metaPath = join(dir, "state", "build-meta.json");
      expect(existsSync(metaPath)).toBe(true);
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as {
        buildInstant: string;
      };
      expect(meta.buildInstant).toBe("2026-09-01T08:30:00.000Z");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not reuse stale build-meta.json when CHREISPLUS_BUILD_TIME is unset", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-stale-meta-"));
    try {
      cpSync(mini, dir, { recursive: true });
      mkdirSync(join(dir, "state"), { recursive: true });
      writeFileSync(
        join(dir, "state", "build-meta.json"),
        `${JSON.stringify({ buildInstant: "2020-01-01T00:00:00.000Z" })}\n`,
      );
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: "1",
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_BUILDING: "1",
      };
      delete env.CHREISPLUS_BUILD_TIME;
      execFileSync("npx", ["astro", "build"], {
        cwd: webRoot,
        env,
        encoding: "utf8",
      });
      const meta = JSON.parse(
        readFileSync(join(dir, "state", "build-meta.json"), "utf8"),
      ) as {
        buildInstant: string;
      };
      expect(meta.buildInstant).not.toBe("2020-01-01T00:00:00.000Z");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ships JSON schemas into dist/schemas during build", () => {
    build(mini);
    expect(
      existsSync(join(webRoot, "dist", "schemas", "treffpunkt.json")),
    ).toBe(true);
  });

  it("ships JSON schemas when CHREISPLUS_SCHEMAS already points at dist/schemas", () => {
    const dest = join(webRoot, "dist", "schemas");
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(dest, "stale.json"), "{}\n");
    build(mini, { CHREISPLUS_SCHEMAS: dest });
    expect(existsSync(join(dest, "treffpunkt.json"))).toBe(true);
  });
});
