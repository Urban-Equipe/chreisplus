import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import node from "@astrojs/node";
import { defineConfig } from "astro/config";

import { buildMeta } from "./src/integrations/build-meta";
import { detailSeo } from "./src/integrations/detail-seo";
import { filterPrerender } from "./src/integrations/filter-prerender";
import { offeneExporte } from "./src/integrations/offene-exporte";
import { assertUniqueSlugs } from "./src/lib/detail/collisions";
import { parseSiteOrigin } from "./src/lib/detail/site";
import { loadEntities } from "./src/lib/load-entities";
import { resolveInstanceDir } from "./src/lib/paths";

const karteAssets = [
  "public/karte/basemap-style.json",
  "public/karte/basemap.fixture.pmtiles",
];
for (const asset of karteAssets) {
  if (!existsSync(fileURLToPath(new URL(asset, import.meta.url)))) {
    throw new Error(`Karten-Asset fehlt: ${asset}`);
  }
}

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
assertUniqueSlugs(loadEntities(instanceDir));
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);

export default defineConfig({
  site: site ?? undefined,
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "always",
  base: process.env.CHREISPLUS_BASE || "/",
  i18n: {
    defaultLocale: "de",
    locales: ["de"],
    routing: {
      prefixDefaultLocale: true,
    },
  },
  integrations: [offeneExporte(), detailSeo(), buildMeta(), filterPrerender()],
});
