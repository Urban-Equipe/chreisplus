import type { APIRoute } from "astro";

import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../../lib/export/load-config";
import { filterRedirectLocation } from "../../lib/filter/redirect";
import { resolveInstanceDir } from "../../lib/paths";

export const prerender = false;

function redirect(location: string, origin: string): Response {
  const baseUrl = new URL(import.meta.env.BASE_URL, `${origin}/`);
  const target = new URL(location.replace(/^\//, ""), baseUrl);
  return Response.redirect(target, 303);
}

export const GET: APIRoute = ({ url }) => {
  const instanceDir = resolveInstanceDir(
    process.env.CHREISPLUS_INSTANCE,
    process.cwd(),
  );
  const kategorien = loadKategorien(instanceDir);
  const quartiere = loadQuartiere(instanceDir);
  const location = filterRedirectLocation(url.searchParams, {
    base: import.meta.env.BASE_URL,
    now: new Date(),
    allowedKeys: new Set(kategorien.map((entry) => entry.key)),
    quartierSlugs: new Set(quartiere.map((entry) => entry.slug)),
    allowedKreis: new Set(kreisNumbers(quartiere)),
  });
  return redirect(location, url.origin);
};
