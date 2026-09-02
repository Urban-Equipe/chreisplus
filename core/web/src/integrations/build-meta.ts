import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AstroIntegration } from "astro";

import { resolveInstanceDir } from "../lib/paths";
import { resolveBuildInstant } from "../lib/zeit/build-instant";

export function buildMeta(): AstroIntegration {
  return {
    name: "chreisplus-build-meta",
    hooks: {
      "astro:build:done": () => {
        const instanceDir = resolveInstanceDir(
          process.env.CHREISPLUS_INSTANCE,
          process.cwd(),
        );
        const buildInstant = resolveBuildInstant(
          process.env,
          () => new Date(),
          "build",
        );
        const stateDir = join(instanceDir, "state");
        mkdirSync(stateDir, { recursive: true });
        writeFileSync(
          join(stateDir, "build-meta.json"),
          `${JSON.stringify({ buildInstant: buildInstant.toISOString() }, null, 2)}\n`,
          "utf8",
        );
      },
    },
  };
}
