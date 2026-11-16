import { cpSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import node from "@astrojs/node";
import { defineConfig } from "astro/config";

import { buildMeta } from "./src/integrations/build-meta";
import { detailSeo } from "./src/integrations/detail-seo";
import { filterIndex } from "./src/integrations/filter-index";
import { filterPrerender } from "./src/integrations/filter-prerender";
import { syncInstanceMedia } from "./src/integrations/instance-media";
import { offeneExporte } from "./src/integrations/offene-exporte";
import { assertUniqueSlugs } from "./src/lib/detail/collisions";
import { allowedDomainsFromSite, parseSiteOrigin } from "./src/lib/detail/site";
import { loadEntities } from "./src/lib/load-entities";
import { resolveInstanceDir } from "./src/lib/paths";
import { ensureDevPagefind, serveDevPagefind } from "./src/lib/suche/dev-index";

const karteAssets = [
  "public/karte/basemap-style.json",
  "public/karte/basemap.fixture.pmtiles",
  "public/karte/fonts/Roboto Regular/0-255.pbf",
  "public/karte/fonts/Roboto Black/0-255.pbf",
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
const publicDir = fileURLToPath(new URL("public", import.meta.url));
const themeAssetsDir = resolve(instanceDir, "theme/assets");
const publicThemeAssetsDir = join(publicDir, "theme-assets");
rmSync(publicThemeAssetsDir, { recursive: true, force: true });
if (existsSync(themeAssetsDir)) {
  cpSync(themeAssetsDir, publicThemeAssetsDir, { recursive: true });
}
syncInstanceMedia(instanceDir, publicDir);
assertUniqueSlugs(loadEntities(instanceDir));
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const siteBase = process.env.CHREISPLUS_BASE || "/";
const webRoot = fileURLToPath(new URL(".", import.meta.url));
const devServer = process.argv.includes("dev");
const devPagefindDir = devServer
  ? ensureDevPagefind(instanceDir, webRoot, siteBase)
  : null;

export default defineConfig({
  site: site ?? undefined,
  output: "static",
  adapter: node({ mode: "standalone" }),
  trailingSlash: "always",
  base: siteBase,
  security: {
    allowedDomains: allowedDomainsFromSite(site),
  },
  i18n: {
    defaultLocale: "de",
    locales: ["de"],
    routing: {
      prefixDefaultLocale: true,
    },
  },
  integrations: [
    offeneExporte(),
    detailSeo(),
    buildMeta(),
    filterIndex(),
    filterPrerender(),
  ],
  vite: {
    plugins:
      devPagefindDir === null
        ? []
        : [
            {
              name: "chreisplus-dev-pagefind",
              configureServer(server) {
                serveDevPagefind(server, devPagefindDir, siteBase);
              },
            },
          ],
    resolve: {
      // Dev must not alias this: Vite then evaluates the UMD file as ESM and
      // every page 500s. The production build (CHREISPLUS_BUILDING) still
      // needs the file, because the ESM build has no default export.
      alias: process.env.CHREISPLUS_BUILDING
        ? [
            {
              find: /^rrule$/,
              replacement: fileURLToPath(
                new URL(
                  "./node_modules/rrule/dist/es5/rrule.js",
                  import.meta.url,
                ),
              ),
            },
          ]
        : [],
    },
    ssr: { external: ["rrule"] },
    // MapLibre starts its worker with { type: "module" }, so the emitted
    // worker bundle has to be an ES module too.
    worker: { format: "es" },
    build: {
      // Small processed <script> tags are otherwise inlined as type=module
      // bodies. Production CSP is script-src 'self' without unsafe-inline,
      // so client modules must stay hashed /_astro/*.js files.
      assetsInlineLimit: 0,
    },
  },
});
