import { defineConfig } from "astro/config";

import { loadEntities } from "./src/lib/load-entities";
import { resolveInstanceDir } from "./src/lib/paths";

const instanceDir = resolveInstanceDir(process.env.CHREISPLUS_INSTANCE, process.cwd());
loadEntities(instanceDir);

export default defineConfig({
  output: "static",
  trailingSlash: "always",
  base: process.env.CHREISPLUS_BASE || "/",
  i18n: {
    defaultLocale: "de",
    locales: ["de"],
    routing: {
      prefixDefaultLocale: true,
    },
  },
});
