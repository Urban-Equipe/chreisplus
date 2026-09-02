import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_TEST_TIMEOUT,
  build,
  colliding,
  invalid,
  webRoot,
  writeMapFixture,
} from "./helpers/build-harness";

describe("astro build failures", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("fails when a Ressource has neither Treffpunkt nor own coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-invalid-resource-"));
    try {
      writeMapFixture(dir, "invalid-resource");
      expect(() => build(dir)).toThrow(/Schema ressource violated/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails on colliding same-type slugs", () => {
    expect(() => build(colliding)).toThrow();
  });

  it("fails on invalid-instance", () => {
    expect(() => build(invalid)).toThrow();
  });

  it("fails when CHREISPLUS_INSTANCE is unset", () => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
    };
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
