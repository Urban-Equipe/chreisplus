import { Temporal } from "@js-temporal/polyfill";

import { stringField } from "../detail/accessors";
import { quelleLinkText } from "../detail/format";
import { canonicalUrl } from "../detail/paths";
import type { QuartierDef } from "../export/load-config";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { cardModel, type PlaceView } from "../liste/card";
import { compareByTitelDe } from "../liste/sort";
import type { EntityTypeKey } from "../theme/types";
import type { JoinedEntity } from "../types";
import { assertMailUrl } from "./mail";

export type DigestItem = {
  typeKey: EntityTypeKey;
  typeLabel: string;
  title: string;
  context: string;
  detailUrl: string;
  sourceLabel: string;
  sourceUrl: string;
  /** Start as the source wrote it (Zurich wall clock); null when it has none. */
  start: string | null;
};

export type DigestSelection = {
  items: DigestItem[];
  total: number;
};

export type SelectAdditionsInput = {
  entities: JoinedEntity[];
  state: FilterState;
  byId: Map<string, JoinedEntity>;
  after: Date;
  through: Date;
  base: string;
  siteOrigin: string;
  quartiere: QuartierDef[];
};

const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const CONTEXT_FALLBACK = "Ohne Ortsangabe";

export class DigestEntityError extends Error {
  readonly entityId: string;

  constructor(entityId: string) {
    super(entityId);
    this.name = "DigestEntityError";
    this.entityId = entityId;
  }
}

function parseFirstSeen(entity: JoinedEntity): Date {
  const raw = entity.first_seen;
  if (typeof raw !== "string" || raw.length === 0 || !ISO_INSTANT.test(raw)) {
    throw new DigestEntityError(entity.id);
  }

  try {
    return new Date(Temporal.Instant.from(raw).epochMilliseconds);
  } catch {
    throw new DigestEntityError(entity.id);
  }
}

function resolveSourceUrl(entityId: string, raw: string | null): string {
  if (raw === null) {
    throw new DigestEntityError(entityId);
  }
  try {
    return assertMailUrl(raw);
  } catch {
    throw new DigestEntityError(entityId);
  }
}

function placeContext(place: PlaceView | null): string {
  if (place === null) {
    return CONTEXT_FALLBACK;
  }

  let context: string;
  switch (place.kind) {
    case "treffpunkt":
      context = place.label;
      break;
    case "address":
      context = place.quartier ?? place.adresse ?? "";
      break;
    case "web":
      context = quelleLinkText(place.url);
      break;
    case "org":
      context = place.name;
      break;
  }

  return context.length > 0 ? context : CONTEXT_FALLBACK;
}

function toDigestItem(
  entity: JoinedEntity,
  entities: JoinedEntity[],
  base: string,
  siteOrigin: string,
): DigestItem {
  const card = cardModel(entity, entities, new Map(), base);
  const sourceUrl = resolveSourceUrl(entity.id, card.quelleHref);

  return {
    typeKey: card.typeKey,
    typeLabel: card.typeLabel,
    title: card.title,
    context: placeContext(card.place),
    // Ressourcen have no detail page: their title goes to their own website.
    detailUrl:
      card.external || card.href === null
        ? sourceUrl
        : canonicalUrl(card.href, siteOrigin),
    sourceLabel: card.quelleText ?? quelleLinkText(sourceUrl),
    sourceUrl,
    start: stringField(entity, "start"),
  };
}

export function selectAdditions(input: SelectAdditionsInput): DigestSelection {
  const filtered = applyFilter(input.entities, input.state, input.byId, {
    mount: "liste",
    now: input.through,
    quartiere: input.quartiere,
  });
  const afterMs = input.after.getTime();
  const throughMs = input.through.getTime();

  const matches = filtered
    .map((entity) => ({ entity, instant: parseFirstSeen(entity) }))
    .filter(
      ({ instant }) =>
        instant.getTime() > afterMs && instant.getTime() <= throughMs,
    )
    .sort((a, b) => {
      const timeCompare = a.instant.getTime() - b.instant.getTime();
      if (timeCompare !== 0) {
        return timeCompare;
      }
      return compareByTitelDe(a.entity, b.entity);
    });

  return {
    total: matches.length,
    items: matches
      .slice(0, 10)
      .map(({ entity }) =>
        toDigestItem(entity, input.entities, input.base, input.siteOrigin),
      ),
  };
}
