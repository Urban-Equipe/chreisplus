import type { APIRoute } from "astro";

import {
  ABO_FILTER_VERSION,
  aboScopeSentence,
  parseAboFilter,
} from "../../../../lib/abo/canonical-filter";
import {
  buildFilterKalender,
  filterPathFromKalenderParam,
  hasFilterKalender,
} from "../../../../lib/abo/filter-kalender";
import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../../../../lib/export/load-config";
import { loadEntities } from "../../../../lib/load-entities";
import { resolveInstanceDir } from "../../../../lib/paths";
import { resolveNow } from "../../../../lib/zeit/now";

export const prerender = false;

function notFound(): Response {
  return new Response("Kalender nicht gefunden.\n", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const GET: APIRoute = ({ params }) => {
  const filterPath = filterPathFromKalenderParam(params.pfad);
  if (filterPath === null) {
    return notFound();
  }
  const instanceDir = resolveInstanceDir(
    process.env.CHREISPLUS_INSTANCE,
    process.cwd(),
  );
  const kategorien = loadKategorien(instanceDir);
  const quartiere = loadQuartiere(instanceDir);
  const state = parseAboFilter(
    ABO_FILTER_VERSION,
    filterPath,
    new Set(kategorien.map((entry) => entry.key)),
    new Set(quartiere.map((entry) => entry.slug)),
    new Set(kreisNumbers(quartiere)),
  );
  if (state === null || !hasFilterKalender(state)) {
    return notFound();
  }
  const scope = aboScopeSentence(state, {
    satzByKey: new Map(kategorien.map((entry) => [entry.key, entry.satzDe])),
    quartierNameBySlug: new Map(
      quartiere.map((entry) => [entry.slug, entry.name]),
    ),
    kreisByQuartierSlug: new Map(
      quartiere.flatMap((entry) =>
        entry.kreis === null ? [] : [[entry.slug, entry.kreis] as const],
      ),
    ),
  });
  const body = buildFilterKalender({
    entities: loadEntities(instanceDir),
    state,
    quartiere,
    calName: `Chreis+: ${scope}`,
    now: resolveNow(),
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="chreisplus-kalender.ics"',
      "Cache-Control": "public, max-age=3600",
    },
  });
};
