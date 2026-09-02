import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

import { buildExports } from "../lib/export/build";
import { loadKategorien, loadQuartiere } from "../lib/export/load-config";
import { loadEntities } from "../lib/load-entities";
import { resolveInstanceDir } from "../lib/paths";

export function offeneExporte(): AstroIntegration {
  return {
    name: "chreisplus-offene-exporte",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const instanceDir = resolveInstanceDir(
          process.env.CHREISPLUS_INSTANCE,
          process.cwd(),
        );
        const files = buildExports({
          entities: loadEntities(instanceDir),
          kategorien: loadKategorien(instanceDir),
          quartiere: loadQuartiere(instanceDir),
        });
        const dist = fileURLToPath(dir);
        for (const [rel, body] of files) {
          const path = join(dist, rel);
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, body, "utf8");
        }
      },
    },
  };
}
