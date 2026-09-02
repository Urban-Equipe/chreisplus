import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

import { buildSeoFiles } from "../lib/detail/seo-files";
import { parseSiteOrigin } from "../lib/detail/site";
import { loadKategorien, loadQuartiere } from "../lib/export/load-config";
import { loadEntities } from "../lib/load-entities";
import { resolveInstanceDir } from "../lib/paths";

export function detailSeo(): AstroIntegration {
  return {
    name: "chreisplus-detail-seo",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const instanceDir = resolveInstanceDir(
          process.env.CHREISPLUS_INSTANCE,
          process.cwd(),
        );
        const files = buildSeoFiles({
          entities: loadEntities(instanceDir),
          base: process.env.CHREISPLUS_BASE || "/",
          site: parseSiteOrigin(process.env.CHREISPLUS_SITE),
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
