import { execFileSync } from "node:child_process";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

import { staticAgendaFilterPaths } from "../lib/agenda/enumerate";
import { loadKategorien, loadQuartiere } from "../lib/export/load-config";
import { staticFilterPaths } from "../lib/filter/enumerate";
import { staticMapFilterPaths } from "../lib/karte/enumerate";
import { loadEntities } from "../lib/load-entities";
import { requireSchemasDir, resolveInstanceDir } from "../lib/paths";

const webRoot = fileURLToPath(new URL("../..", import.meta.url));

function enumerateHitPaths(
  instanceDir: string,
): { mount: string; pfad: string }[] {
  const keys = loadKategorien(instanceDir).map((k) => k.key);
  const slugs = loadQuartiere(instanceDir).map((q) => q.slug);
  const entities = loadEntities(instanceDir);
  return [
    ...staticFilterPaths(entities, keys, slugs).map(({ params: { pfad } }) => ({
      mount: "liste",
      pfad,
    })),
    ...staticMapFilterPaths(entities, keys, slugs).map(
      ({ params: { pfad } }) => ({
        mount: "karte",
        pfad,
      }),
    ),
    ...staticAgendaFilterPaths(entities, keys, slugs).map(
      ({ params: { pfad } }) => ({
        mount: "agenda",
        pfad,
      }),
    ),
  ];
}

export function filterPrerender(): AstroIntegration {
  return {
    name: "chreisplus-filter-prerender",
    hooks: {
      "astro:build:done": ({ logger }) => {
        const instanceDir = resolveInstanceDir(
          process.env.CHREISPLUS_INSTANCE,
          process.cwd(),
        );
        const distDir = join(webRoot, "dist");
        cpSync(requireSchemasDir(), join(distDir, "schemas"), {
          recursive: true,
        });
        const manifestPath = join(distDir, "filter-prerender-paths.json");
        writeFileSync(
          manifestPath,
          `${JSON.stringify(
            {
              base: process.env.CHREISPLUS_BASE || "/",
              paths: enumerateHitPaths(instanceDir),
            },
            null,
            2,
          )}\n`,
          "utf8",
        );
        const { CHREISPLUS_BUILDING: _building, ...restEnv } = process.env;
        execFileSync(process.execPath, ["scripts/prerender-filter-hits.mjs"], {
          cwd: webRoot,
          env: {
            ...restEnv,
            ASTRO_NODE_AUTOSTART: "disabled",
          },
          stdio: "inherit",
        });
        logger.info("Prerendered hit filter pages via SSR snapshot");
      },
    },
  };
}
