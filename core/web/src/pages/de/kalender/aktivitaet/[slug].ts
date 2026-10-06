import type { APIRoute } from "astro";

import { slugOf, titelDe } from "../../../../lib/detail/accessors";
import { staticPathsFor } from "../../../../lib/detail/paths";
import { indexById } from "../../../../lib/detail/related";
import { buildCalendarIcs } from "../../../../lib/export/ics";
import { loadEntities } from "../../../../lib/load-entities";
import { resolveInstanceDir } from "../../../../lib/paths";
import type { JoinedEntity } from "../../../../lib/types";

export function getStaticPaths() {
  const instanceDir = resolveInstanceDir(
    process.env.CHREISPLUS_INSTANCE,
    process.cwd(),
  );
  const entities = loadEntities(instanceDir);
  return staticPathsFor("aktivitaet", entities).filter(
    (entry) => typeof entry.props.entity.start === "string",
  );
}

export const GET: APIRoute = ({ props }) => {
  const entity = props.entity as JoinedEntity;
  const entities = props.entities as JoinedEntity[];
  const body = buildCalendarIcs([entity], titelDe(entity), indexById(entities));
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slugOf(entity)}.ics"`,
    },
  });
};
