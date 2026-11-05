import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

import { indexById } from "../lib/detail/related";
import {
  buildFilterIndex,
  serializeFilterIndex,
} from "../lib/filter/count-index";
import { loadEntities } from "../lib/load-entities";
import { resolveInstanceDir } from "../lib/paths";
import { resolveNow } from "../lib/zeit/now";

export function filterIndex(): AstroIntegration {
  return {
    name: "chreisplus-filter-index",
    hooks: {
      "astro:build:done": ({ dir }) => {
        const instanceDir = resolveInstanceDir(
          process.env.CHREISPLUS_INSTANCE,
          process.cwd(),
        );
        const entities = loadEntities(instanceDir);
        const byId = indexById(entities);
        const now = resolveNow();
        const body = serializeFilterIndex(
          buildFilterIndex(entities, byId, now),
        );
        const dist = fileURLToPath(dir);
        const path = join(dist, "karte", "filter-index.json");
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, body, "utf8");
      },
    },
  };
}
